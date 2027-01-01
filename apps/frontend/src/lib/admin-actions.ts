import { formatKyivDateTime } from '@inrium/shared';
import type { AdminAction, AdminActionType, ReportReason } from '@/lib/api';
import { APPLICATION_STATUS_LABEL, GAME_STATUS_LABEL } from '@/lib/game-labels';
import { roleLabel } from '@/lib/labels';

export const ACTION_LABEL: Record<AdminActionType, string> = {
  ROLE_CHANGED: 'Змінено роль',
  MODERATOR_GRANTED: 'Надано право модератора',
  MODERATOR_REVOKED: 'Забрано право модератора',
  AUTHOR_GRANTED: 'Надано право автора',
  AUTHOR_REVOKED: 'Забрано право автора',
  USER_BLOCKED: 'Заблоковано',
  USER_UNBLOCKED: 'Розблоковано',
  GAME_APPROVED: 'Гру схвалено',
  GAME_RETURNED: 'Гру повернено майстру',
  GAME_REMOVED: 'Гру прибрано з сайту',
  REPORT_ACCEPTED: 'Скаргу прийнято',
  REPORT_REJECTED: 'Скаргу відхилено',
  GAME_EDITED: 'Змінено чужу гру',
  GAME_CANCELLED: 'Скасовано чужу гру',
  GAME_DELETED: 'Стерто чужу гру',
  APPLICATION_APPROVED: 'Схвалено заявку',
  APPLICATION_REJECTED: 'Відхилено заявку',
  APPLICATION_CANCELLED: 'Відкликано заявку',
  PLAYER_REMOVED: 'Виключено гравця',
  COMMUNITY_ADMIN_GRANTED: 'Призначено адміном спільноти',
  COMMUNITY_ADMIN_REVOKED: 'Забрано право адміна спільноти',
  COMMUNITY_APPROVED: 'Спільноту схвалено',
  COMMUNITY_RETURNED: 'Спільноту повернено автору',
  COMMUNITY_DELETED: 'Спільноту видалено',
};

export const REPORT_REASON_LABEL: Record<ReportReason, string> = {
  SPAM: 'Спам або реклама',
  ABUSE: 'Образи',
  FRAUD: 'Обман',
  UNSAFE: 'Небезпечна поведінка',
  OTHER: 'Інше',
};

const FIELD_LABEL: Record<string, string> = {
  title: 'Назва',
  slug: 'Адреса',
  status: 'Статус',
  maxPlayers: 'Місць',
  startsAt: 'Початок',
};

/** Довгі або технічні значення не показуємо, лише сам факт зміни. */
const CHANGED_ONLY: Record<string, string> = {
  description: 'Опис змінено',
  coverImageUrl: 'Обкладинку змінено',
  gameSystemId: 'Систему змінено',
  communityId: 'Спільноту змінено',
};

function fieldValue(field: string, value: string | number | null | undefined): string {
  if (value === null || value === undefined || value === '') return 'немає';
  if (field === 'status') return GAME_STATUS_LABEL[value] ?? String(value);
  if (field === 'startsAt') return formatKyivDateTime(String(value));
  return String(value);
}

/** Що саме змінилося, рядками для журналу. */
export function actionDetails({ type, before, after }: Pick<AdminAction, 'type' | 'before' | 'after'>): string[] {
  if (type === 'ROLE_CHANGED') return [`${roleLabel(String(before?.role))} → ${roleLabel(String(after?.role))}`];
  if (type === 'GAME_EDITED') {
    return Object.keys(after ?? {}).map(
      (field) =>
        CHANGED_ONLY[field] ??
        `${FIELD_LABEL[field] ?? field}: ${fieldValue(field, before?.[field])} → ${fieldValue(field, after?.[field])}`,
    );
  }
  if (after?.community) return [`Спільнота: ${after.community}`];
  if (after?.reports) return [`Скарг: ${after.reports}`];
  if (after?.status && before?.status) {
    const label = (status: string | number) => APPLICATION_STATUS_LABEL[status] ?? String(status);
    return [`${label(before.status)} → ${label(after.status)}`];
  }
  return [];
}
