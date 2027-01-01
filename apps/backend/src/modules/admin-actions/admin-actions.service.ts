import { Injectable } from '@nestjs/common';
import { AdminActionTarget, type AdminActionType, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import type { AdminActionQueryDto } from './dto/admin-action-query.dto';

export interface AdminActionInput {
  type: AdminActionType;
  actorId: string;
  target: { type: 'USER'; id: string } | { type: 'GAME' | 'COMMUNITY'; id: string; title: string };
  reason?: string | null;
  before?: Prisma.InputJsonObject;
  after?: Prisma.InputJsonObject;
}

const PERSON_SELECT = { id: true, displayName: true, email: true, status: true } as const;

/** Журнал адміністрування. Запис робиться лише всередині транзакції самої дії. */
@Injectable()
export class AdminActionsService {
  constructor(private readonly prisma: PrismaService) {}

  async record(tx: Prisma.TransactionClient, { target, reason, ...action }: AdminActionInput): Promise<void> {
    await tx.adminAction.create({
      data: {
        ...action,
        reason: reason?.trim() || null,
        targetType: target.type,
        targetId: target.id,
        targetTitle: target.type === 'USER' ? null : target.title,
      },
    });
  }

  async list({ page = 1, limit = 30, search, type }: AdminActionQueryDto) {
    const where: Prisma.AdminActionWhereInput = { type };
    const term = search?.trim();
    if (term) {
      const people = await this.prisma.user.findMany({
        where: {
          OR: [
            { displayName: { contains: term, mode: 'insensitive' } },
            { email: { contains: term, mode: 'insensitive' } },
          ],
        },
        select: { id: true },
      });
      const ids = people.map((p) => p.id);
      where.OR = [{ actorId: { in: ids } }, { targetType: AdminActionTarget.USER, targetId: { in: ids } }];
    }

    const [rows, total] = await Promise.all([
      this.prisma.adminAction.findMany({
        where,
        include: { actor: { select: PERSON_SELECT } },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.adminAction.count({ where }),
    ]);

    const userIds = rows.filter((r) => r.targetType === AdminActionTarget.USER).map((r) => r.targetId);
    const users = await this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, displayName: true },
    });
    const names = new Map(users.map((u) => [u.id, u.displayName]));

    return {
      items: rows.map(({ actorId: _actorId, targetType, targetId, targetTitle, ...row }) => ({
        ...row,
        target: {
          type: targetType,
          id: targetId,
          name: targetType === AdminActionTarget.USER ? (names.get(targetId) ?? null) : targetTitle,
        },
      })),
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }
}
