/** Поля користувача, які бачить він сам і guards. Хеш пароля сюди не потрапляє ніколи. */
export const USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  role: true,
  status: true,
  isModerator: true,
  isAuthor: true,
  avatarUrl: true,
  bio: true,
  emailVerified: true,
  gameEmailsEnabled: true,
  createdAt: true,
  updatedAt: true,
} as const;
