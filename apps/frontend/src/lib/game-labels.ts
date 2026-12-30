import type { MyGameItem } from '@/lib/api';

export const GAME_STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Чернетка',
  OPEN: 'Відкрита',
  FULL: 'Закрита для заявок',
  IN_PROGRESS: 'Триває',
  FINISHED: 'Завершена',
  CANCELLED: 'Скасована',
};

type ManagedState = Pick<MyGameItem, 'status' | 'reviewStatus' | 'reviewReason' | 'removedAt' | 'removedReason'>;

/** Стан гри для майстра й адміна: рішення модератора важливіше за статус набору. */
export function managedGameState(game: ManagedState): { label: string; tone: 'ok' | 'wait' | 'bad'; note: string | null } {
  if (game.removedAt) return { label: 'Прибрана модератором', tone: 'bad', note: game.removedReason };
  if (game.status === 'DRAFT' && game.reviewStatus === 'RETURNED') {
    return { label: 'Потрібні правки', tone: 'bad', note: game.reviewReason };
  }
  if (game.status !== 'CANCELLED' && game.reviewStatus === 'PENDING') {
    return { label: 'На перевірці', tone: 'wait', note: null };
  }
  return { label: GAME_STATUS_LABEL[game.status] ?? game.status, tone: 'ok', note: null };
}

/** Чи відкриється сторінка гри на сайті для всіх. */
export function hasPublicPage(game: Pick<MyGameItem, 'status' | 'reviewStatus' | 'removedAt'>): boolean {
  return !['DRAFT', 'CANCELLED'].includes(game.status) && game.reviewStatus === 'APPROVED' && !game.removedAt;
}

/** Статус набору на публічних сторінках */
export const RECRUITMENT_STATUS_LABEL: Record<string, string> = {
  OPEN: 'Відкрита для заявок',
  FULL: 'Закрита для заявок',
  IN_PROGRESS: 'Гра триває',
  FINISHED: 'Завершена',
  CANCELLED: 'Скасована',
};

export const APPLICATION_STATUS_LABEL: Record<string, string> = {
  PENDING: 'Очікує рішення',
  APPROVED: 'Схвалено',
  REJECTED: 'Відхилено',
  CANCELLED: 'Скасовано',
  REMOVED: 'Виключено майстром',
  CLOSED: 'Закрито',
};

export const APPLICATION_STATUS_COLOR: Record<string, string> = {
  PENDING: '#f59e0b',
  APPROVED: '#10b981',
  REJECTED: '#ef4444',
  CANCELLED: '#6b7280',
  REMOVED: '#a855f7',
  CLOSED: '#6b7280',
};

export const APPLICATION_EVENT_LABEL: Record<string, string> = {
  APPLICATION_SUBMITTED: 'Заявку подано',
  APPLICATION_WITHDRAWN: 'Заявку відкликано',
  APPLICATION_APPROVED: 'Заявку схвалено',
  APPLICATION_REJECTED: 'Заявку відхилено',
  PLAYER_REMOVED: 'Гравця виключено',
  APPLICATION_CLOSED: 'Заявку закрито без рішення',
};

export function recruitmentStatusLabel(status: string): string {
  return RECRUITMENT_STATUS_LABEL[status] ?? GAME_STATUS_LABEL[status] ?? status;
}

/** Короткий список імен гравців для карток */
export function formatApprovedPlayerNames(names: string[], maxVisible = 3): string {
  if (names.length === 0) return '';
  if (names.length <= maxVisible) return names.join(', ');
  const visible = names.slice(0, maxVisible).join(', ');
  return `${visible}… +${names.length - maxVisible}`;
}

export function slugifyTitle(title: string): string {
  const map: Record<string, string> = {
    а: 'a', б: 'b', в: 'v', г: 'h', ґ: 'g', д: 'd', е: 'e', є: 'ye', ж: 'zh', з: 'z',
    и: 'y', і: 'i', ї: 'yi', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p',
    р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'kh', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'shch', ь: '', ю: 'yu', я: 'ya',
  };
  return title.toLowerCase().split('').map((c) => map[c] ?? c).join('')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').substring(0, 80);
}
