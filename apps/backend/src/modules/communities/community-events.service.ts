import { Injectable } from '@nestjs/common';
import { CommunityEventType, type Prisma } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { ACTIVE_ADMIN_WHERE } from './community-visibility';

interface CommunityEventInput {
  type: CommunityEventType;
  communityId: string;
  actorId: string;
  /** Кого стосується подія. */
  userId: string | null;
  note?: string | null;
  itemTitle?: string;
}

/** Про ці події людина дізнається, якщо зробила їх не сама. */
const FOR_PERSON: CommunityEventType[] = [
  CommunityEventType.JOIN_APPROVED,
  CommunityEventType.JOIN_REJECTED,
  CommunityEventType.MEMBER_REMOVED,
  CommunityEventType.COMMUNITY_ADMIN_GRANTED,
  CommunityEventType.COMMUNITY_ADMIN_REVOKED,
  CommunityEventType.COMMUNITY_APPROVED,
  CommunityEventType.COMMUNITY_RETURNED,
  CommunityEventType.COMMUNITY_UNTAGGED,
];

/** Пише подію спільноти і сповіщення її отримувачам. Лише всередині транзакції самої дії. */
@Injectable()
export class CommunityEventsService {
  constructor(private readonly notifications: NotificationsService) {}

  async record(tx: Prisma.TransactionClient, { note, ...input }: CommunityEventInput): Promise<void> {
    const event = await tx.communityEvent.create({ data: { ...input, note: note?.trim() || null } });
    const recipients = await this.recipients(tx, input);
    await this.notifications.notifyCommunity(tx, event.id, recipients.filter((id) => id !== input.actorId));
  }

  private async recipients(
    tx: Prisma.TransactionClient,
    { type, communityId, userId }: Omit<CommunityEventInput, 'note'>,
  ): Promise<string[]> {
    if (FOR_PERSON.includes(type)) return userId ? [userId] : [];
    if (type !== CommunityEventType.JOIN_REQUESTED) return [];
    const admins = await tx.communityMember.findMany({
      where: { communityId, ...ACTIVE_ADMIN_WHERE },
      select: { userId: true },
    });
    return admins.map((a) => a.userId);
  }
}
