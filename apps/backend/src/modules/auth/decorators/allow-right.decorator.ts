import { SetMetadata } from '@nestjs/common';
import type { UserPublic } from '../types/auth-response.type';

export const RIGHT_KEY = 'allowRight';

export type UserRight = Extract<keyof UserPublic, 'isModerator' | 'isAuthor'>;

/** Пускає також людей з окремим правом, хоч би яка в них роль. Разом із @Roles, що перелічує ролі, яким право не потрібне. */
export const AllowRight = (right: UserRight) => SetMetadata(RIGHT_KEY, right);
