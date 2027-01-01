/**
 * Аварійна видача ролі адміністратора, якщо в адмінку більше ніхто не може зайти.
 *
 *   pnpm --filter @inrium/backend admin:grant -- --email=person@example.com            # dry-run
 *   pnpm --filter @inrium/backend admin:grant -- --email=person@example.com --apply    # видати
 *
 * Акаунт має вже існувати й бути активним. Дія потрапляє в журнал адмінки без автора.
 */
import { AdminActionTarget, AdminActionType, PrismaClient, UserRole, UserStatus } from '@prisma/client';

export async function grantAdmin(prisma: PrismaClient, rawEmail: string, apply: boolean): Promise<string> {
  const email = rawEmail.trim().toLowerCase();
  return prisma.$transaction(async (tx) => {
    // Те саме блокування, що й у UsersService: ролі змінюються по одній.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('account-changes'))`;
    const user = await tx.user.findUnique({ where: { email }, select: { id: true, role: true, status: true } });
    if (!user) throw new Error('Акаунта з такою поштою немає. Спочатку зареєструйте його на сайті.');
    if (user.status !== UserStatus.ACTIVE) throw new Error('Акаунт заблокований або видалений.');
    if (user.role === UserRole.ADMIN) return 'Цей акаунт уже має роль адміністратора.';
    if (!apply) return `Dry-run: роль ${user.role} буде змінено на ADMIN. Додайте --apply, щоб видати.`;

    await tx.user.update({ where: { id: user.id }, data: { role: UserRole.ADMIN } });
    await tx.adminAction.create({
      data: {
        type: AdminActionType.ROLE_CHANGED,
        targetType: AdminActionTarget.USER,
        targetId: user.id,
        reason: 'Серверна команда admin:grant',
        before: { role: user.role },
        after: { role: UserRole.ADMIN },
      },
    });
    return 'Роль адміністратора видано.';
  });
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const email = args.find((a) => a.startsWith('--email='))?.slice('--email='.length);
  if (!email) throw new Error('Вкажіть пошту: --email=person@example.com');
  const prisma = new PrismaClient();
  try {
    console.log(await grantAdmin(prisma, email, args.includes('--apply')));
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
