import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { AdminActionType, Prisma, ReportStatus, ReportTarget, UserStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AdminActionsService } from '../admin-actions/admin-actions.service';
import type { UserPublic } from '../auth/types/auth-response.type';
import { isPublicGame } from '../games/game-visibility';
import type { CreateReportDto } from './dto/create-report.dto';
import type { PageQueryDto } from './dto/page-query.dto';
import type { ResolveReportsDto } from './dto/resolve-reports.dto';

/** Те, на що скаржаться. ownerId — майстер гри або сам власник профілю. */
interface Subject {
  ownerId: string;
  snapshot: { title: string; text: string };
}

@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly actions: AdminActionsService,
  ) {}

  async create(user: UserPublic, { targetType, targetId, reason, comment }: CreateReportDto) {
    return this.prisma.$transaction(async (tx) => {
      // Блокування рядка скаржника робить перевірку «вже скаржився» надійною для одночасних запитів.
      const [reporter] = await tx.$queryRaw<Array<{ status: UserStatus }>>`
        SELECT status FROM "User" WHERE id = ${user.id} FOR NO KEY UPDATE`;
      if (reporter?.status !== UserStatus.ACTIVE) throw new UnauthorizedException('Обліковий запис неактивний');

      const subject = await this.findSubject(tx, targetType, targetId);
      if (!subject) throw new NotFoundException('Сторінку вже прибрано');
      if (subject.ownerId === user.id) throw new ConflictException('На себе поскаржитися не можна');
      const open = await tx.report.count({
        where: { reporterId: user.id, targetType, targetId, status: ReportStatus.OPEN },
      });
      if (open) throw new ConflictException('Ви вже поскаржилися. Модератор ще розглядає скаргу.');

      return tx.report.create({
        data: { targetType, targetId, ...subject, reporterId: user.id, reason, comment },
        select: { id: true, status: true, createdAt: true },
      });
    });
  }

  /** Скільки об'єктів чекають рішення: кілька скарг на одну гру — одна справа. */
  async countWaiting(user: UserPublic): Promise<number> {
    const groups = await this.prisma.report.groupBy({ by: ['targetType', 'targetId'], where: this.waiting(user) });
    return groups.length;
  }

  async queue(user: UserPublic, { page = 1, limit = 20 }: PageQueryDto) {
    const where = this.waiting(user);
    const [groups, total] = await Promise.all([
      this.prisma.report.groupBy({
        by: ['targetType', 'targetId'],
        where,
        orderBy: [{ _min: { createdAt: 'asc' } }, { targetId: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.countWaiting(user),
    ]);
    const items = await Promise.all(
      groups.map(async ({ targetType, targetId }) => {
        const reports = await this.prisma.report.findMany({
          where: { ...where, targetType, targetId },
          select: {
            id: true,
            reason: true,
            comment: true,
            snapshot: true,
            createdAt: true,
            owner: { select: { id: true, displayName: true, status: true } },
            reporter: { select: { id: true, displayName: true } },
          },
          orderBy: { createdAt: 'asc' },
        });
        return {
          targetType,
          targetId,
          owner: reports[0]?.owner ?? null,
          current: await this.currentState(targetType, targetId),
          reports: reports.map(({ owner: _owner, ...report }) => report),
        };
      }),
    );
    return { items, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  /** Закриває всі відкриті скарги на об'єкт, нічого з ним не роблячи. */
  async resolve(user: UserPublic, { targetType, targetId, accepted }: ResolveReportsDto): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const report = await tx.report.findFirst({ where: { targetType, targetId, status: ReportStatus.OPEN } });
      if (!report) throw new ConflictException('Цю скаргу вже розглянули.');
      if (report.ownerId === user.id) {
        throw new ForbiddenException('Скаргу на вас має розглянути інший модератор.');
      }
      const count = await closeReports(tx, { targetType, targetId }, user.id, accepted);
      if (!count) throw new ConflictException('Цю скаргу вже розглянули.');
      await this.actions.record(tx, {
        type: accepted ? AdminActionType.REPORT_ACCEPTED : AdminActionType.REPORT_REJECTED,
        actorId: user.id,
        target:
          targetType === ReportTarget.GAME
            ? { type: 'GAME', id: targetId, title: (report.snapshot as Subject['snapshot'] | null)?.title ?? '' }
            : { type: 'USER', id: targetId },
        after: { reports: count },
      });
    });
  }

  /** Скарги на себе та власні ігри людина не бачить: у них видно, хто поскаржився. */
  private waiting(user: UserPublic): Prisma.ReportWhereInput {
    return { status: ReportStatus.OPEN, ownerId: { not: user.id } };
  }

  private async findSubject(
    tx: Prisma.TransactionClient,
    targetType: ReportTarget,
    id: string,
  ): Promise<Subject | null> {
    if (targetType === ReportTarget.GAME) {
      const game = await tx.game.findUnique({ where: { id } });
      if (!game || !isPublicGame(game)) return null;
      return { ownerId: game.masterId, snapshot: { title: game.title, text: game.description } };
    }
    const person = await tx.user.findUnique({ where: { id, status: UserStatus.ACTIVE } });
    return person && { ownerId: id, snapshot: { title: person.displayName, text: person.bio ?? '' } };
  }

  /** Який вигляд має об'єкт зараз; null, якщо його вже немає. */
  private async currentState(targetType: ReportTarget, id: string) {
    if (targetType === ReportTarget.USER) {
      const person = await this.prisma.user.findUnique({ where: { id, status: { not: UserStatus.DELETED } } });
      if (!person) return null;
      const isPublic = person.status === UserStatus.ACTIVE;
      return { title: person.displayName, text: person.bio ?? '', isPublic, url: `/users/${id}` };
    }
    const game = await this.prisma.game.findUnique({ where: { id } });
    return game && { title: game.title, text: game.description, isPublic: isPublicGame(game), url: `/games/${game.slug}` };
  }
}

/** Закриває відкриті скарги разом із рішенням щодо самого об'єкта; повертає їхню кількість. */
export async function closeReports(
  tx: Prisma.TransactionClient,
  target: { targetType: ReportTarget; targetId: string },
  resolvedById: string,
  accepted: boolean,
): Promise<number> {
  const { count } = await tx.report.updateMany({
    where: { ...target, status: ReportStatus.OPEN },
    data: {
      status: accepted ? ReportStatus.ACCEPTED : ReportStatus.REJECTED,
      resolvedById,
      resolvedAt: new Date(),
    },
  });
  return count;
}
