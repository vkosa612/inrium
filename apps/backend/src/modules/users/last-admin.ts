import { BadRequestException } from '@nestjs/common';
import { Prisma, UserRole, UserStatus } from '@prisma/client';

export async function lockActiveAdmins(tx: Prisma.TransactionClient): Promise<Array<{ id: string }>> {
  return tx.$queryRaw<Array<{ id: string }>>`
    SELECT id FROM "User"
    WHERE role = 'ADMIN' AND status = 'ACTIVE'
    FOR UPDATE
  `;
}

export async function assertNotLastActiveAdmin(
  tx: Prisma.TransactionClient,
  userId: string,
  action: 'demote' | 'delete' | 'block',
): Promise<void> {
  const admins = await lockActiveAdmins(tx);
  const targetIsActiveAdmin = admins.some((admin) => admin.id === userId);
  if (targetIsActiveAdmin && admins.length <= 1) {
    const message =
      action === 'delete'
        ? 'Неможливо видалити останнього адміністратора.'
        : action === 'block'
          ? 'Неможливо заблокувати останнього адміністратора.'
          : 'Неможливо понизити останнього адміністратора.';
    throw new BadRequestException(message);
  }
}

export function isActiveAdmin(user: { role: UserRole; status: UserStatus }): boolean {
  return user.role === UserRole.ADMIN && user.status === UserStatus.ACTIVE;
}
