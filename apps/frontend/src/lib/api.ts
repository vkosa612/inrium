/**
 * Типізований API-клієнт INRIUM. Транспорт (cookie, CSRF, refresh) — у `./http`.
 *
 * Серверні компоненти: BACKEND_URL (внутрішня мережа). Браузер: same-origin `/api` (NEXT_PUBLIC_API_URL).
 * Токени автентифікації в JavaScript недоступні (HttpOnly cookie).
 */
import {
  ApiRequestError,
  apiFetch,
  apiFetchAuth,
  apiUploadFile,
  invalidateCsrfToken,
} from './http';
import { publicData, type CacheTag } from './cache-tags';

export { ApiRequestError, apiFetchAuth };

// ─── Content ─────────────────────────────────────────────────────────────────

export interface ContentAuthor {
  id: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface ContentCategory {
  id: string;
  name: string;
  slug: string;
}

export interface CoverFocusFields {
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
}

/** Тег спільноти на грі або статті. */
export interface CommunityTag {
  id: string;
  slug: string;
  name: string;
}

export interface ContentItem {
  id: string;
  slug: string;
  type: 'NEWS' | 'ARTICLE' | 'GAME_SYSTEM' | 'KIT' | 'HELP_PAGE';
  status: 'PUBLISHED';
  title: string;
  excerpt: string | null;
  coverImageUrl: string | null;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  isFeatured: boolean;
  publishedAt: string | null;
  createdAt: string;
  author: ContentAuthor | null;
  category: ContentCategory | null;
  tags: Array<{ tag: { id: string; name: string; slug: string } }>;
  community?: CommunityTag | null;
}

export interface ContentItemFull extends ContentItem {
  content: string;
}

export interface PaginatedList {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPrevPage: boolean;
}

export interface ContentList extends PaginatedList {
  items: ContentItem[];
}

export interface ContentQuery {
  type?: string;
  page?: number;
  limit?: number;
  category?: string;
  tag?: string;
  community?: string;
  search?: string;
}

function buildQuery(params: Record<string, string | number | undefined>): string {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`)
    .join('&');
  return q ? `?${q}` : '';
}

export async function fetchContent(query: ContentQuery = {}): Promise<ContentList> {
  const qs = buildQuery(query as Record<string, string | number | undefined>);
  return apiFetch<ContentList>(`/content${qs}`, publicData(['content', 'users'], { store: !query.search }));
}

export async function fetchFeatured(): Promise<ContentItem[]> {
  return apiFetch<ContentItem[]>('/content/featured', publicData(['content', 'users']));
}

export async function fetchContentBySlug(slug: string): Promise<ContentItemFull> {
  return apiFetch<ContentItemFull>(`/content/${slug}`, publicData(['content', 'users']));
}

// ─── Auth ────────────────────────────────────────────────────────────────────

export interface AuthUser {
  id: string;
  email: string;
  displayName: string;
  role: 'PLAYER' | 'GAME_MASTER' | 'EDITOR' | 'ADMIN';
  status: 'ACTIVE' | 'BLOCKED' | 'DELETED';
  /** Перевіряє ігри та скарги; додається до будь-якої ролі. */
  isModerator?: boolean;
  /** Пише статті в блог; додається до будь-якої ролі. */
  isAuthor?: boolean;
  /** Є власні ігри, навіть якщо роль майстра вже забрали. */
  hasGames?: boolean;
  avatarUrl: string | null;
  bio?: string | null;
  gameEmailsEnabled?: boolean;
  createdAt?: string;
}

/** Код помилки входу, коли email не підтверджено. */
export const EMAIL_NOT_VERIFIED_CODE = 'EMAIL_NOT_VERIFIED';

/** Код помилки входу з правильним паролем у заблокований акаунт. */
export const ACCOUNT_BLOCKED_CODE = 'ACCOUNT_BLOCKED';

/** Вхід: сервер ставить HttpOnly cookie, у тілі — лише користувач. */
export async function apiLogin(
  email: string,
  password: string,
  captchaToken?: string,
): Promise<AuthUser> {
  const res = await apiFetch<{ user: AuthUser }>('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password, ...(captchaToken ? { captchaToken } : {}) }),
  });
  invalidateCsrfToken(); // CSRF-токен прив'язаний до сесії
  return res.user;
}

/** Реєстрація: сервер завжди відповідає нейтрально (не розкриває, чи існує email); автологіну немає. */
export async function apiRegister(
  email: string,
  password: string,
  displayName: string,
  captchaToken?: string,
): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/register', {
    method: 'POST',
    body: JSON.stringify({ email, password, displayName, ...(captchaToken ? { captchaToken } : {}) }),
  });
}

export async function apiLogout(): Promise<void> {
  try {
    await apiFetch<{ message: string }>('/auth/logout', { method: 'POST' });
  } finally {
    invalidateCsrfToken();
  }
}

export async function apiResendVerification(
  email: string,
  captchaToken?: string,
): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/resend-verification', {
    method: 'POST',
    body: JSON.stringify({ email, ...(captchaToken ? { captchaToken } : {}) }),
  });
}

/** Поточний користувач (за cookie). Кидає ApiRequestError(401), якщо сесії немає. */
export async function apiGetMe(): Promise<AuthUser> {
  return apiFetchAuth<AuthUser>('/auth/me');
}

export interface UpdateProfilePayload {
  displayName?: string;
  bio?: string;
  avatarUrl?: string;
}

/** Листи про заявки, перенесення й скасування ігор. */
export async function apiSetGameEmails(enabled: boolean): Promise<AuthUser> {
  return apiFetchAuth<AuthUser>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify({ gameEmailsEnabled: enabled }),
  });
}

export async function apiUpdateProfile(payload: UpdateProfilePayload): Promise<AuthUser> {
  return apiFetchAuth<AuthUser>('/users/me', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function apiChangePassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ message: string }> {
  return apiFetchAuth<{ message: string }>('/users/me/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export interface DeleteAccountPayload {
  password: string;
  confirmation: string;
}

export interface AccountDeletionPreview {
  /** Ігри, які буде скасовано: у них є заявки гравців. */
  cancelledGames: Array<{ id: string; title: string; startsAt: string | null; approvedCount: number; pendingCount: number }>;
  /** Ігри без жодної заявки: зникнуть повністю. */
  deletedGameCount: number;
  /** Власні активні заявки на чужі ігри, які буде відкликано. */
  withdrawnApplicationCount: number;
}

export async function apiGetAccountDeletionPreview(): Promise<AccountDeletionPreview> {
  return apiFetchAuth<AccountDeletionPreview>('/users/me/deletion-preview');
}

export async function apiDeleteMyAccount(
  payload: DeleteAccountPayload,
): Promise<{ message: string }> {
  return apiFetchAuth<{ message: string }>('/users/me/delete-account', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiVerifyEmail(token: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token }),
  });
}

export async function apiRequestPasswordReset(
  email: string,
  captchaToken?: string,
): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/request-password-reset', {
    method: 'POST',
    body: JSON.stringify({ email, ...(captchaToken ? { captchaToken } : {}) }),
  });
}

export async function apiResetPassword(token: string, newPassword: string): Promise<{ message: string }> {
  return apiFetch<{ message: string }>('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

export type BookmarkTargetType = 'CONTENT' | 'HELP' | 'SYSTEM' | 'KIT';

export interface BookmarkItem {
  id: string;
  targetType: BookmarkTargetType;
  targetId: string;
  createdAt: string;
  title: string | null;
  slug: string | null;
  url: string | null;
  excerpt: string | null;
  imageUrl: string | null;
  unavailable: boolean;
}

export interface BookmarkCheckResult {
  bookmarked: boolean;
  bookmarkId: string | null;
}

export async function apiGetBookmarks(): Promise<BookmarkItem[]> {
  return apiFetchAuth<BookmarkItem[]>('/bookmarks');
}

export async function apiAddBookmark(
  targetType: BookmarkTargetType,
  targetId: string,
): Promise<BookmarkItem> {
  return apiFetchAuth<BookmarkItem>('/bookmarks', {
    method: 'POST',
    body: JSON.stringify({ targetType, targetId }),
  });
}

export async function apiRemoveBookmark(bookmarkId: string): Promise<{ message: string }> {
  return apiFetchAuth<{ message: string }>(`/bookmarks/${bookmarkId}`, {
    method: 'DELETE',
  });
}

export async function apiCheckBookmark(
  targetType: BookmarkTargetType,
  targetId: string,
): Promise<BookmarkCheckResult> {
  const qs = `?targetType=${encodeURIComponent(targetType)}&targetId=${encodeURIComponent(targetId)}`;
  return apiFetchAuth<BookmarkCheckResult>(`/bookmarks/check${qs}`);
}

// ─── Uploads ──────────────────────────────────────────────────────────────────

export interface UploadImageResult {
  url: string;
  filename: string;
  mimeType: string;
  size: number;
}

/** Resolve relative upload paths for img src (same-origin /uploads/...). */
export function resolveMediaUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const trimmed = url.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('data:')) {
    return trimmed;
  }
  return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
}

/** Absolute URL for OpenGraph / metadata. */
export function resolveAbsoluteMediaUrl(url: string | null | undefined): string | undefined {
  const resolved = resolveMediaUrl(url);
  if (!resolved) return undefined;
  if (resolved.startsWith('http://') || resolved.startsWith('https://')) return resolved;
  const base = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
  return `${base.replace(/\/$/, '')}${resolved}`;
}

/** Upload cover image (ADMIN/EDITOR/blog author). Do not set Content-Type — browser sets multipart boundary. */
export async function apiUploadImage(file: File): Promise<UploadImageResult> {
  return apiUploadFile<UploadImageResult>('/uploads/image', file, {
    401: 'Увійдіть в акаунт ADMIN/EDITOR для завантаження зображень',
    403: 'Недостатньо прав для завантаження зображень',
    413: 'Файл занадто великий (макс. 5 MB)',
    415: 'Дозволені лише JPG, PNG або WebP',
  });
}

/** Upload game cover (GAME_MASTER owner or ADMIN). */
export async function apiUploadGameCover(gameId: string, file: File): Promise<UploadImageResult> {
  const result = await apiUploadFile<{ upload: UploadImageResult }>(`/games/${gameId}/cover`, file, {
    401: 'Увійдіть в акаунт',
    403: 'Недостатньо прав для завантаження обкладинки',
    413: 'Файл занадто великий (макс. 5 MB)',
    415: 'Дозволені лише JPG, PNG або WebP',
  });
  return result.upload;
}

// ─── CMS (Admin only) ─────────────────────────────────────────────────────────

export type ContentStatus = 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
export type ContentType = 'NEWS' | 'ARTICLE' | 'GAME_SYSTEM' | 'KIT' | 'HELP_PAGE';

/** Content item as seen by admins — any status, includes body */
export interface ContentItemAdmin {
  id: string;
  slug: string;
  type: ContentType;
  status: ContentStatus;
  title: string;
  excerpt: string | null;
  content: string;
  coverImageUrl: string | null;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  isFeatured: boolean;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
  author: ContentAuthor | null;
  category: ContentCategory | null;
  tags: Array<{ tag: { id: string; name: string; slug: string } }>;
  community?: { id: string; name: string } | null;
}

export interface ContentListAdmin {
  items: ContentItemAdmin[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AdminContentQuery {
  type?: ContentType;
  status?: ContentStatus;
  page?: number;
  limit?: number;
  search?: string;
}

export interface CreateContentPayload {
  title: string;
  slug?: string;
  type: ContentType;
  status?: ContentStatus;
  excerpt?: string;
  content: string;
  coverImageUrl?: string;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  isFeatured?: boolean;
  categoryId?: string;
  /** Порожній рядок знімає тег. */
  communityId?: string;
}

export type UpdateContentPayload = Partial<CreateContentPayload>;

export async function apiGetAdminContentList(
  query: AdminContentQuery = {},
): Promise<ContentListAdmin> {
  const qs = buildQuery(query as Record<string, string | number | undefined>);
  return apiFetchAuth<ContentListAdmin>(`/content/admin/list${qs}`);
}

export async function apiGetContentByIdAdmin(id: string): Promise<ContentItemAdmin> {
  return apiFetchAuth<ContentItemAdmin>(`/content/admin/${id}`);
}

export async function apiCreateContent(
  payload: CreateContentPayload,
): Promise<ContentItemAdmin> {
  return apiFetchAuth<ContentItemAdmin>('/content', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiUpdateContent(
  id: string,
  payload: UpdateContentPayload,
): Promise<ContentItemAdmin> {
  return apiFetchAuth<ContentItemAdmin>(`/content/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function apiDeleteContent(id: string): Promise<void> {
  await apiFetchAuth<void>(`/content/${id}`, { method: 'DELETE' });
}

// ─── Blog authors ─────────────────────────────────────────────────────────────

export async function apiGetMyArticles(page = 1): Promise<ContentListAdmin> {
  return apiFetchAuth<ContentListAdmin>(`/content/my/articles?page=${page}`);
}

export async function apiGetMyArticle(id: string): Promise<ContentItemAdmin> {
  return apiFetchAuth<ContentItemAdmin>(`/content/my/articles/${id}`);
}

// ─── Game Systems ─────────────────────────────────────────────────────────────

export interface GameSystem {
  id: string;
  slug: string;
  title: string;
  shortDescription: string | null;
  complexity: string | null;
  genre: string | null;
  tags: string[];
  imageUrl: string | null;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  status: ContentStatus;
  publishedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GameSystemFull extends GameSystem {
  description: string;
}

export interface SystemList extends PaginatedList {
  items: GameSystem[];
}

export interface CreateSystemPayload {
  title: string;
  slug?: string;
  description: string;
  shortDescription?: string;
  complexity?: string;
  genre?: string;
  tags?: string[];
  imageUrl?: string;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  status?: ContentStatus;
}
export type UpdateSystemPayload = Partial<CreateSystemPayload>;

export async function apiGetSystems(query: { search?: string; genre?: string; complexity?: string; tag?: string; page?: number; limit?: number } = {}): Promise<SystemList> {
  const qs = buildQuery(query as Record<string, string | number | undefined>);
  return apiFetch<SystemList>(`/systems${qs}`, publicData(['systems'], { store: !query.search }));
}

export async function apiGetSystemBySlug(slug: string): Promise<GameSystemFull> {
  return apiFetch<GameSystemFull>(`/systems/${slug}`, publicData(['systems']));
}

export async function apiGetAdminSystemsList(query: { status?: ContentStatus; search?: string; page?: number } = {}): Promise<SystemList> {
  const qs = buildQuery(query as Record<string, string | number | undefined>);
  return apiFetchAuth<SystemList>(`/systems/admin/list${qs}`);
}

export async function apiGetSystemByIdAdmin(id: string): Promise<GameSystemFull> {
  return apiFetchAuth<GameSystemFull>(`/systems/admin/${id}`);
}

export async function apiCreateSystem(payload: CreateSystemPayload): Promise<GameSystemFull> {
  return apiFetchAuth<GameSystemFull>('/systems', { method: 'POST', body: JSON.stringify(payload) });
}

export async function apiUpdateSystem(id: string, payload: UpdateSystemPayload): Promise<GameSystemFull> {
  return apiFetchAuth<GameSystemFull>(`/systems/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export async function apiDeleteSystem(id: string): Promise<void> {
  await apiFetchAuth<void>(`/systems/${id}`, { method: 'DELETE' });
}

// ─── Home ─────────────────────────────────────────────────────────────────────

export interface HomeStats {
  news: number;
  articles: number;
  systems: number;
  help: number;
  games: number;
  communities: number;
}

export interface HelpItem {
  id: string;
  slug: string;
  title: string;
  excerpt: string | null;
  publishedAt: string | null;
  createdAt: string;
  category: ContentCategory | null;
}

export interface HomeData {
  featured: ContentItem[];
  latestNews: ContentItem[];
  latestArticles: ContentItem[];
  systems: GameSystem[];
  helpItems: HelpItem[];
  games: GameListItem[];
  communities: Pick<Community, 'id' | 'name' | 'slug' | 'description' | 'coverImageUrl' | 'coverPositionX' | 'coverPositionY' | 'coverScale'>[];
  stats: HomeStats;
}

export interface HomePageBlock {
  id: string;
  type: string;
  title: string;
  subtitle: string | null;
  position: number;
  enabled: boolean;
}

export async function apiGetHomeBlocks(): Promise<HomePageBlock[]> {
  return apiFetch<HomePageBlock[]>('/home-blocks', publicData(['home']));
}

export async function apiGetHome(): Promise<HomeData> {
  return apiFetch<HomeData>('/home', publicData(['home', 'content', 'systems', 'games', 'communities', 'users']));
}

export interface HomeBannerData {
  imageUrl: string | null;
  coverPositionX: number;
  coverPositionY: number;
  coverScale: number;
  /** Окреме зображення для телефона; null — основне з мобільним кадром. */
  mobileImageUrl: string | null;
  mobileCoverPositionX: number;
  mobileCoverPositionY: number;
  mobileCoverScale: number;
  badge: string | null;
  title: string;
  description: string | null;
  primaryButtonText: string | null;
  primaryButtonUrl: string | null;
  secondaryButtonText: string | null;
  secondaryButtonUrl: string | null;
  layout?: string;
  textAlign?: string;
  mobileTextAlign?: string;
  verticalAlign?: string;
  textWidth?: number;
  titleSize?: string;
  mobileTitleSize?: string;
  textColor?: string;
  textGap?: string;
  contentPadding?: string;
  desktopHeight?: number;
  mobileHeight?: number;
  badgeVisible?: boolean;
  titleVisible?: boolean;
  descriptionVisible?: boolean;
  overlayEnabled?: boolean;
  overlayOpacity?: number;
  overlayDirection?: string;
  overlayColor?: string;
  backgroundColor?: string;
  primaryButtonVisible?: boolean;
  secondaryButtonVisible?: boolean;
  primaryButtonStyle?: string;
  secondaryButtonStyle?: string;
  primaryButtonOrder?: number;
  secondaryButtonOrder?: number;
  primaryButtonNewTab?: boolean;
  secondaryButtonNewTab?: boolean;
}

export interface HomeBannerAdmin extends HomeBannerData {
  isActive: boolean;
  updatedAt: string;
}

export type SaveHomeBannerPayload = Record<
  | 'imageUrl' | 'mobileImageUrl' | 'badge' | 'title' | 'description'
  | 'primaryButtonText' | 'primaryButtonUrl' | 'secondaryButtonText' | 'secondaryButtonUrl',
  string
> & Pick<
  HomeBannerAdmin,
  | 'isActive' | 'coverPositionX' | 'coverPositionY' | 'coverScale'
  | 'mobileCoverPositionX' | 'mobileCoverPositionY' | 'mobileCoverScale'
  | 'layout' | 'textAlign' | 'mobileTextAlign' | 'verticalAlign' | 'textWidth'
  | 'titleSize' | 'mobileTitleSize' | 'textColor' | 'textGap' | 'contentPadding'
  | 'desktopHeight' | 'mobileHeight' | 'badgeVisible' | 'titleVisible' | 'descriptionVisible'
  | 'overlayEnabled' | 'overlayOpacity' | 'overlayDirection' | 'overlayColor' | 'backgroundColor'
  | 'primaryButtonVisible' | 'secondaryButtonVisible' | 'primaryButtonStyle' | 'secondaryButtonStyle'
  | 'primaryButtonOrder' | 'secondaryButtonOrder' | 'primaryButtonNewTab' | 'secondaryButtonNewTab'
>;

export interface HomeBannerSlidePublic {
  id: string;
  sortOrder: number;
  document: import('@/lib/banner-document').BannerDocument;
}

export interface HomeBannerSlideAdmin extends HomeBannerSlidePublic {
  visible: boolean;
  draftDocument: import('@/lib/banner-document').BannerDocument;
  publishedDocument: import('@/lib/banner-document').BannerDocument | null;
  publishedAt: string | null;
  updatedAt: string;
}

/** Опубліковані видимі слайди головної. */
export async function apiGetHomeBannerSlides(): Promise<HomeBannerSlidePublic[]> {
  return apiFetch<HomeBannerSlidePublic[]>('/home-banner', publicData(['home']));
}

export async function apiListHomeBannerSlides(): Promise<HomeBannerSlideAdmin[]> {
  return apiFetchAuth<HomeBannerSlideAdmin[]>('/home-banner/admin');
}

export async function apiCreateHomeBannerSlide(): Promise<HomeBannerSlideAdmin> {
  return apiFetchAuth<HomeBannerSlideAdmin>('/home-banner/admin', { method: 'POST', body: '{}' });
}

export async function apiSaveHomeBannerDraft(id: string, document: import('@/lib/banner-document').BannerDocument): Promise<HomeBannerSlideAdmin> {
  return apiFetchAuth<HomeBannerSlideAdmin>(`/home-banner/admin/${id}/draft`, { method: 'PUT', body: JSON.stringify({ document }) });
}

export async function apiPublishHomeBannerSlide(id: string): Promise<HomeBannerSlideAdmin> {
  return apiFetchAuth<HomeBannerSlideAdmin>(`/home-banner/admin/${id}/publish`, { method: 'POST', body: '{}' });
}

export async function apiDuplicateHomeBannerSlide(id: string): Promise<HomeBannerSlideAdmin> {
  return apiFetchAuth<HomeBannerSlideAdmin>(`/home-banner/admin/${id}/duplicate`, { method: 'POST', body: '{}' });
}

export async function apiPatchHomeBannerSlide(id: string, patch: { visible?: boolean; sortOrder?: number }): Promise<HomeBannerSlideAdmin> {
  return apiFetchAuth<HomeBannerSlideAdmin>(`/home-banner/admin/${id}`, { method: 'PATCH', body: JSON.stringify(patch) });
}

export async function apiReorderHomeBannerSlides(ids: string[]): Promise<HomeBannerSlideAdmin[]> {
  return apiFetchAuth<HomeBannerSlideAdmin[]>('/home-banner/admin/reorder', { method: 'PUT', body: JSON.stringify({ ids }) });
}

export async function apiDeleteHomeBannerSlide(id: string): Promise<{ deleted: boolean }> {
  return apiFetchAuth<{ deleted: boolean }>(`/home-banner/admin/${id}`, { method: 'DELETE' });
}

// ─── Search ───────────────────────────────────────────────────────────────────

export interface SearchResult {
  id: string;
  type: 'content' | 'help' | 'system';
  subtype: string | null;
  title: string;
  slug: string;
  excerpt: string | null;
  url: string;
  updatedAt: string;
}

export interface SearchResponse {
  results: SearchResult[];
  total: number;
  query: string;
}

export async function apiSearch(q: string): Promise<SearchResponse> {
  const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  return apiFetch<SearchResponse>(`/search${qs}`, { cache: 'no-store' });
}

// ─── Help ─────────────────────────────────────────────────────────────────────

export interface HelpList extends PaginatedList {
  items: ContentItem[];
}

export async function apiGetHelp(
  query: { category?: string; tag?: string; search?: string; page?: number; limit?: number } = {},
): Promise<HelpList> {
  const qs = buildQuery({ ...query, type: 'HELP_PAGE' } as Record<string, string | number | undefined>);
  return apiFetch<HelpList>(`/help${qs}`, publicData(['content', 'users'], { store: !query.search }));
}

export async function apiGetHelpBySlug(slug: string): Promise<ContentItemFull> {
  return apiFetch<ContentItemFull>(`/help/${slug}`, publicData(['content', 'users']));
}

// ─── Sitemap ──────────────────────────────────────────────────────────────────

export interface SitemapData {
  content: Array<{ slug: string; updatedAt: string }>;
  help: Array<{ slug: string; updatedAt: string }>;
  systems: Array<{ slug: string; updatedAt: string }>;
  games: Array<{ slug: string; updatedAt: string }>;
  communities: Array<{ slug: string; updatedAt: string }>;
}

export async function apiGetSitemap(): Promise<SitemapData> {
  return apiFetch<SitemapData>('/sitemap', {
    next: { revalidate: 3600, tags: ['content', 'systems', 'games', 'communities'] satisfies CacheTag[] },
  });
}

// ─── Games ────────────────────────────────────────────────────────────────────

export interface GameMaster {
  id: string;
  displayName: string;
  avatarUrl: string | null;
  /** Акаунт видалено або заблоковано: публічного профілю немає, посилання не показуємо. */
  noProfile?: boolean;
}

export interface GameListItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImageUrl?: string | null;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  status: string;
  maxPlayers: number | null;
  startsAt: string | null;
  createdAt: string;
  updatedAt: string;
  master: GameMaster;
  gameSystem: { id: string; slug: string; title: string } | null;
  community?: CommunityTag | null;
  approvedCount: number;
  approvedPlayers?: string[];
}

export interface GameDetail extends GameListItem {
  applications: Array<{
    id: string;
    status: string;
    user: GameMaster;
  }>;
}

export interface GameList extends PaginatedList {
  items: GameListItem[];
}

export async function apiGetGames(
  query: { status?: string; gameSystemId?: string; community?: string; when?: 'upcoming' | 'past'; search?: string; page?: number; limit?: number } = {},
): Promise<GameList> {
  const qs = buildQuery(query);
  return apiFetch<GameList>(`/games${qs}`, publicData(['games', 'users', 'systems'], { store: !query.search }));
}

export async function apiGetGameBySlug(slug: string): Promise<GameDetail> {
  return apiFetch<GameDetail>(`/games/${slug}`, publicData(['games', 'users', 'systems']));
}

export async function apiApplyToGame(gameId: string, message?: string): Promise<GameApplication> {
  return apiFetchAuth<GameApplication>(`/games/${gameId}/apply`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });
}

export type GameStatus = 'DRAFT' | 'OPEN' | 'FULL' | 'IN_PROGRESS' | 'FINISHED' | 'CANCELLED';
export type ApplicationStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED' | 'REMOVED' | 'CLOSED';

export interface ApplicationEvent {
  id: string;
  type: string;
  actorRole: 'PLAYER' | 'MASTER' | 'ADMIN' | 'SYSTEM';
  note: string | null;
  createdAt: string;
}

export interface GameApplication {
  id: string;
  status: ApplicationStatus;
  message: string | null;
  createdAt: string;
  updatedAt?: string;
  events?: ApplicationEvent[];
  user?: GameMaster;
  game?: {
    status: GameStatus;
    approvedCount: number;
    maxPlayers: number | null;
  };
}

/** Стан перевірки модератором; видно лише майстру та адмінам. */
export interface GameReviewState {
  reviewStatus: 'PENDING' | 'APPROVED' | 'RETURNED' | null;
  reviewReason: string | null;
  removedAt: string | null;
  removedReason: string | null;
}

export interface MyGameItem extends GameListItem, GameReviewState {
  applicationCount: number;
  pendingApplicationCount: number;
}

export interface MyGameApplication {
  id: string;
  status: ApplicationStatus;
  message: string | null;
  createdAt: string;
  updatedAt: string;
  events: ApplicationEvent[];
  game: {
    id: string;
    slug: string;
    title: string;
    status: GameStatus;
    startsAt: string | null;
    master: { id: string; displayName: string };
    /** Причина скасування, якщо майстер її вказав. */
    cancelReason: string | null;
    /** false, якщо публічної сторінки гри немає. */
    hasPage: boolean;
  };
}

export interface CreateGamePayload {
  title: string;
  slug?: string;
  description: string;
  status?: GameStatus;
  maxPlayers?: number;
  startsAt?: string | null;
  gameSystemId?: string;
  /** Порожній рядок знімає тег. */
  communityId?: string;
  coverImageUrl?: string;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
}

export type UpdateGamePayload = Partial<CreateGamePayload>;

export async function apiGetMyGames(): Promise<MyGameItem[]> {
  return apiFetchAuth<MyGameItem[]>('/games/my/games');
}

export interface Publishing {
  /** Нові ігри спершу перевіряє модератор. */
  needsReview: boolean;
  conducted: number;
  required: number;
}

export async function apiGetPublishing(): Promise<Publishing> {
  return apiFetchAuth<Publishing>('/games/my/publishing');
}

export async function apiGetMyApplications(): Promise<MyGameApplication[]> {
  return apiFetchAuth<MyGameApplication[]>('/games/my/applications');
}

export interface ManagedGame extends Omit<GameListItem, 'community'>, GameReviewState {
  community: { id: string; name: string } | null;
  applicationCount: number;
}

export async function apiGetGameById(id: string): Promise<ManagedGame> {
  return apiFetchAuth<ManagedGame>(`/games/by-id/${id}`);
}

export async function apiGetGameApplications(gameId: string): Promise<GameApplication[]> {
  return apiFetchAuth<GameApplication[]>(`/games/by-id/${gameId}/applications`);
}

export async function apiGetMyGameApplication(gameId: string): Promise<{ application: GameApplication | null }> {
  return apiFetchAuth<{ application: GameApplication | null }>(`/games/by-id/${gameId}/my-application`);
}

export async function apiCreateGame(payload: CreateGamePayload): Promise<GameListItem> {
  return apiFetchAuth<GameListItem>('/games', { method: 'POST', body: JSON.stringify(payload) });
}

export async function apiUpdateGame(id: string, payload: UpdateGamePayload): Promise<GameListItem> {
  return apiFetchAuth<GameListItem>(`/games/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export async function apiDeleteGame(id: string): Promise<void> {
  await apiFetchAuth<void>(`/games/${id}`, { method: 'DELETE' });
}

export async function apiCancelGame(id: string, reason?: string): Promise<void> {
  await apiFetchAuth(`/games/${id}/cancel`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export async function apiCancelGameApplication(gameId: string, appId: string): Promise<GameApplication> {
  return apiFetchAuth<GameApplication>(`/games/${gameId}/applications/${appId}/cancel`, { method: 'PATCH' });
}

export async function apiApproveGameApplication(gameId: string, appId: string): Promise<GameApplication> {
  return apiFetchAuth<GameApplication>(`/games/${gameId}/applications/${appId}/approve`, { method: 'PATCH' });
}

export async function apiRejectGameApplication(gameId: string, appId: string, reason?: string): Promise<GameApplication> {
  return apiFetchAuth<GameApplication>(`/games/${gameId}/applications/${appId}/reject`, { method: 'PATCH', body: JSON.stringify({ reason }) });
}

export async function apiRemoveGameApplication(gameId: string, appId: string, reason?: string): Promise<GameApplication> {
  return apiFetchAuth<GameApplication>(`/games/${gameId}/applications/${appId}/remove`, { method: 'PATCH', body: JSON.stringify({ reason }) });
}

/** Alias for public game detail by slug */
export const apiGetGame = apiGetGameBySlug;

// ─── Public users ─────────────────────────────────────────────────────────────

export interface PublicUserProfile {
  id: string;
  displayName: string;
  role: string;
  avatarUrl: string | null;
  bio: string | null;
  createdAt: string;
}

export async function apiGetPublicUser(id: string): Promise<PublicUserProfile> {
  return apiFetch<PublicUserProfile>(`/users/${id}`, publicData(['users']));
}

// ─── Communities ──────────────────────────────────────────────────────────────

export interface Community {
  id: string;
  name: string;
  slug: string;
  description: string;
  coverImageUrl: string | null;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PublicCommunity extends Community {
  memberCount: number;
}

export interface CommunityDetail extends PublicCommunity {
  /** false, якщо в спільноти немає адміна, який прийме заявку. */
  acceptsRequests: boolean;
}

export interface CommunityList extends PaginatedList {
  items: PublicCommunity[];
}

export async function apiGetCommunities(
  query: { search?: string; page?: number; limit?: number } = {},
): Promise<CommunityList> {
  const qs = buildQuery(query);
  return apiFetch<CommunityList>(`/communities${qs}`, publicData(['communities'], { store: !query.search }));
}

export async function apiGetCommunityBySlug(slug: string): Promise<CommunityDetail> {
  return apiFetch<CommunityDetail>(`/communities/${slug}`, publicData(['communities']));
}

// ─── Community members ────────────────────────────────────────────────────────

export type CommunityMemberStatus = 'PENDING' | 'MEMBER' | 'REJECTED' | 'WITHDRAWN' | 'LEFT' | 'REMOVED';

export interface CommunityMembership {
  status: CommunityMemberStatus;
  isAdmin: boolean;
}

export interface MyCommunity extends CommunityMembership {
  community: CommunityTag & { isPublished: boolean };
  /** Скільки заявок чекає; завжди 0, якщо людина не адмін спільноти. */
  pendingCount: number;
}

export interface MyCommunities {
  memberships: MyCommunity[];
  proposals: Array<{ id: string; name: string; reviewStatus: 'PENDING' | 'RETURNED'; reviewReason: string | null }>;
}

type MembershipResult = { membership: CommunityMembership | null };

const post = <T>(path: string, body: object = {}) =>
  apiFetchAuth<T>(path, { method: 'POST', body: JSON.stringify(body) });

export const apiGetMyCommunities = () => apiFetchAuth<MyCommunities>('/communities/my/list');
export const apiGetMembership = (id: string) => apiFetchAuth<MembershipResult>(`/communities/${id}/membership`);
export const apiJoinCommunity = (id: string, message?: string) =>
  post<MembershipResult>(`/communities/${id}/join`, { message });
/** Відкликає заявку або виводить зі спільноти. */
export const apiLeaveCommunity = (id: string) => post<MembershipResult>(`/communities/${id}/leave`);

export interface ManagedCommunity extends PublicCommunity {
  pendingCount: number;
}

export interface CommunityMemberRow extends CommunityMembership {
  message: string | null;
  updatedAt: string;
  user: { id: string; displayName: string; avatarUrl: string | null };
}

export const apiGetManagedCommunity = (id: string) => apiFetchAuth<ManagedCommunity>(`/communities/${id}/manage`);

export async function apiGetCommunityMembers(
  id: string,
  query: { status: 'PENDING' | 'MEMBER'; page?: number; search?: string },
): Promise<Paged<CommunityMemberRow>> {
  return apiFetchAuth<Paged<CommunityMemberRow>>(`/communities/${id}/members${buildQuery(query)}`);
}

export async function apiDecideMember(
  id: string,
  userId: string,
  action: 'approve' | 'reject' | 'remove',
  reason?: string,
): Promise<void> {
  await post(`/communities/${id}/members/${userId}/${action}`, action === 'approve' ? {} : { reason });
}

export interface CommunityPagePayload {
  description: string;
  /** Лише порожній рядок: прибрати обкладинку. */
  coverImageUrl?: '';
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
}

export async function apiUpdateCommunityPage(id: string, payload: CommunityPagePayload): Promise<void> {
  await apiFetchAuth(`/communities/${id}/page`, { method: 'PATCH', body: JSON.stringify(payload) });
}

export async function apiUploadCommunityCover(id: string, file: File): Promise<UploadImageResult> {
  const result = await apiUploadFile<{ upload: UploadImageResult }>(`/communities/${id}/cover`, file, {
    401: 'Увійдіть в акаунт',
    403: 'Недостатньо прав для завантаження обкладинки',
    413: 'Файл занадто великий (макс. 5 MB)',
    415: 'Дозволені лише JPG, PNG або WebP',
  });
  return result.upload;
}

export async function apiUntagCommunity(id: string, kind: 'games' | 'articles', itemId: string, reason?: string): Promise<void> {
  await post(`/communities/${id}/${kind}/${itemId}/untag`, { reason });
}

// ─── Community proposals ──────────────────────────────────────────────────────

export interface CommunityProposal extends Omit<Community, 'isPublished' | 'createdAt'> {
  reviewStatus: 'PENDING' | 'RETURNED';
  reviewReason: string | null;
}

export type CommunityProposalPayload = CommunityPagePayload & { name: string };

export const apiProposeCommunity = (payload: CommunityProposalPayload) =>
  post<CommunityProposal>('/communities/proposals', payload);
export const apiGetProposal = (id: string) => apiFetchAuth<CommunityProposal>(`/communities/proposals/${id}`);
export const apiUpdateProposal = (id: string, payload: CommunityProposalPayload) =>
  apiFetchAuth<CommunityProposal>(`/communities/proposals/${id}`, { method: 'PATCH', body: JSON.stringify(payload) });

// ─── Admin users ──────────────────────────────────────────────────────────────

export interface AdminUser {
  id: string;
  email: string;
  displayName: string;
  role: AuthUser['role'];
  status: AuthUser['status'];
  avatarUrl: string | null;
  bio: string | null;
  emailVerified: boolean;
  isModerator: boolean;
  isAuthor: boolean;
  blockedAt: string | null;
  blockReason: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserList extends PaginatedList {
  items: AdminUser[];
}

export async function apiGetAdminUsers(
  query: { page?: number; limit?: number; search?: string; status?: string } = {},
): Promise<AdminUserList> {
  const qs = buildQuery(query);
  return apiFetchAuth<AdminUserList>(`/users${qs}`);
}

export async function apiAdminUpdateUserRole(userId: string, role: AuthUser['role']): Promise<AdminUser> {
  return apiFetchAuth<AdminUser>(`/users/${userId}/role`, {
    method: 'PATCH',
    body: JSON.stringify({ role }),
  });
}

export async function apiAdminUpdateUserRights(
  userId: string,
  rights: { isModerator?: boolean; isAuthor?: boolean },
): Promise<AdminUser> {
  return apiFetchAuth<AdminUser>(`/users/${userId}/rights`, { method: 'PATCH', body: JSON.stringify(rights) });
}

export interface BlockPreview {
  cancelledGames: AccountDeletionPreview['cancelledGames'];
  /** Майбутні ігри без заявок: повернуться в чернетки. */
  draftedGameCount: number;
  withdrawnApplicationCount: number;
}

export async function apiGetBlockPreview(userId: string): Promise<BlockPreview> {
  return apiFetchAuth<BlockPreview>(`/users/${userId}/block-preview`);
}

export async function apiBlockUser(userId: string, reason: string): Promise<AdminUser> {
  return apiFetchAuth<AdminUser>(`/users/${userId}/block`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export async function apiUnblockUser(userId: string): Promise<AdminUser> {
  return apiFetchAuth<AdminUser>(`/users/${userId}/unblock`, { method: 'POST' });
}

// ─── Admin action log ─────────────────────────────────────────────────────────

export type AdminActionType =
  | 'ROLE_CHANGED'
  | 'MODERATOR_GRANTED'
  | 'MODERATOR_REVOKED'
  | 'AUTHOR_GRANTED'
  | 'AUTHOR_REVOKED'
  | 'USER_BLOCKED'
  | 'USER_UNBLOCKED'
  | 'GAME_APPROVED'
  | 'GAME_RETURNED'
  | 'GAME_REMOVED'
  | 'REPORT_ACCEPTED'
  | 'REPORT_REJECTED'
  | 'GAME_EDITED'
  | 'GAME_CANCELLED'
  | 'GAME_DELETED'
  | 'APPLICATION_APPROVED'
  | 'APPLICATION_REJECTED'
  | 'APPLICATION_CANCELLED'
  | 'PLAYER_REMOVED'
  | 'COMMUNITY_ADMIN_GRANTED'
  | 'COMMUNITY_ADMIN_REVOKED'
  | 'COMMUNITY_APPROVED'
  | 'COMMUNITY_RETURNED'
  | 'COMMUNITY_DELETED';

type ActionData = Record<string, string | number | null> | null;

export interface AdminAction {
  id: string;
  type: AdminActionType;
  /** null — серверна команда. */
  actor: { id: string; displayName: string; email: string } | null;
  target: { type: 'USER' | 'GAME' | 'COMMUNITY'; id: string; name: string | null };
  reason: string | null;
  before: ActionData;
  after: ActionData;
  createdAt: string;
}

export interface Paged<T> {
  items: T[];
  total: number;
  page: number;
  totalPages: number;
}

export async function apiGetAdminActions(
  query: { page?: number; search?: string; type?: string } = {},
): Promise<Paged<AdminAction>> {
  return apiFetchAuth<Paged<AdminAction>>(`/admin/actions${buildQuery(query)}`);
}

export async function apiGetAdminGames(
  query: { page?: number; search?: string; status?: string } = {},
): Promise<Paged<MyGameItem>> {
  return apiFetchAuth<Paged<MyGameItem>>(`/admin/games${buildQuery(query)}`);
}

// ─── Moderation ───────────────────────────────────────────────────────────────

export interface ReviewGame {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImageUrl: string | null;
  status: GameStatus;
  reviewStatus: 'PENDING' | 'APPROVED';
  changedAfterReview: boolean;
  maxPlayers: number | null;
  startsAt: string | null;
  updatedAt: string;
  master: GameMaster;
  gameSystem: { id: string; slug: string; title: string } | null;
  conductedGames: number;
}

export async function apiGetModerationSummary(): Promise<{ games: number; reports: number; communities: number }> {
  return apiFetchAuth<{ games: number; reports: number; communities: number }>('/moderation/summary');
}

export async function apiGetReviewQueue(page = 1): Promise<Paged<ReviewGame>> {
  return apiFetchAuth<Paged<ReviewGame>>(`/moderation/games?page=${page}`);
}

/** updatedAt — версія, яку бачив модератор: змінену відтоді гру сервер не схвалить. */
export async function apiApproveGame(id: string, updatedAt: string): Promise<void> {
  await apiFetchAuth(`/moderation/games/${id}/approve`, { method: 'POST', body: JSON.stringify({ updatedAt }) });
}

export async function apiReturnGame(id: string, reason: string): Promise<void> {
  await apiFetchAuth(`/moderation/games/${id}/return`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export async function apiRemoveGame(id: string, reason: string): Promise<void> {
  await apiFetchAuth(`/moderation/games/${id}/remove`, { method: 'POST', body: JSON.stringify({ reason }) });
}

export type ReportTarget = 'GAME' | 'USER';
export type ReportReason = 'SPAM' | 'ABUSE' | 'FRAUD' | 'UNSAFE' | 'OTHER';

export async function apiCreateReport(payload: {
  targetType: ReportTarget;
  targetId: string;
  reason: ReportReason;
  comment?: string;
}): Promise<void> {
  await apiFetchAuth('/reports', { method: 'POST', body: JSON.stringify(payload) });
}

export interface ReportGroup {
  targetType: ReportTarget;
  targetId: string;
  owner: { id: string; displayName: string; status: AuthUser['status'] } | null;
  /** Який вигляд об'єкт має зараз; null, якщо його вже стерли. */
  current: { title: string; text: string; isPublic: boolean; url: string } | null;
  reports: Array<{
    id: string;
    reason: ReportReason;
    comment: string | null;
    snapshot: { title: string; text: string } | null;
    createdAt: string;
    reporter: { id: string; displayName: string };
  }>;
}

export async function apiGetReports(page = 1): Promise<Paged<ReportGroup>> {
  return apiFetchAuth<Paged<ReportGroup>>(`/moderation/reports?page=${page}`);
}

export async function apiResolveReports(targetType: ReportTarget, targetId: string, accepted: boolean): Promise<void> {
  await apiFetchAuth('/moderation/reports/resolve', {
    method: 'POST',
    body: JSON.stringify({ targetType, targetId, accepted }),
  });
}

// ─── Admin dashboard stats ────────────────────────────────────────────────────

export interface AdminStats {
  content: { total: number; published: number; drafts: number; news: number; articles: number };
  systems: number;
  communities: number;
  games: number;
  /** null для редактора: кількість акаунтів бачить лише ADMIN. */
  users: { total: number; blocked: number } | null;
  generatedAt: string;
}

export async function apiGetAdminStats(): Promise<AdminStats> {
  return apiFetchAuth<AdminStats>('/admin/stats');
}

// ─── Admin communities ────────────────────────────────────────────────────────

export interface AdminCommunity extends PublicCommunity {
  adminCount: number;
  pendingCount: number;
}

export async function apiGetAdminCommunities(): Promise<AdminCommunity[]> {
  return apiFetchAuth<AdminCommunity[]>('/communities/admin/list');
}

export type WaitingProposal = CommunityProposal & { proposedBy: { id: string; displayName: string } };

export const apiGetProposalQueue = ({ page }: { page: number }) =>
  apiFetchAuth<Paged<WaitingProposal>>(`/communities/admin/proposals?page=${page}`);

/** updatedAt — версія, яку бачив адмін: змінену відтоді заявку сервер не схвалить. */
export async function apiApproveCommunity(id: string, updatedAt: string): Promise<void> {
  await post(`/communities/${id}/approve`, { updatedAt });
}

export async function apiReturnCommunity(id: string, reason: string): Promise<void> {
  await post(`/communities/${id}/return`, { reason });
}

export async function apiSetCommunityAdmin(id: string, userId: string, isAdmin: boolean): Promise<void> {
  await apiFetchAuth(`/communities/${id}/admins/${userId}`, isAdmin ? { method: 'PUT', body: '{}' } : { method: 'DELETE' });
}

export async function apiCreateCommunity(payload: {
  name: string;
  slug?: string;
  description: string;
  coverImageUrl?: string;
  coverPositionX?: number;
  coverPositionY?: number;
  coverScale?: number;
  isPublished?: boolean;
}): Promise<Community> {
  return apiFetchAuth<Community>('/communities', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiUpdateCommunity(
  id: string,
  payload: Partial<{
    name: string;
    slug: string;
    description: string;
    coverImageUrl: string;
    coverPositionX: number;
    coverPositionY: number;
    coverScale: number;
    isPublished: boolean;
  }>,
): Promise<Community> {
  return apiFetchAuth<Community>(`/communities/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export async function apiDeleteCommunity(id: string): Promise<void> {
  await apiFetchAuth<void>(`/communities/${id}`, { method: 'DELETE' });
}

// ─── Notifications ────────────────────────────────────────────────────────────

export type NotificationType =
  | 'APPLICATION_SUBMITTED'
  | 'APPLICATION_WITHDRAWN'
  | 'APPLICATION_APPROVED'
  | 'APPLICATION_REJECTED'
  | 'PLAYER_REMOVED'
  | 'GAME_RESCHEDULED'
  | 'GAME_CANCELLED'
  | 'GAME_APPROVED'
  | 'GAME_RETURNED'
  | 'GAME_REMOVED'
  | 'JOIN_REQUESTED'
  | 'JOIN_APPROVED'
  | 'JOIN_REJECTED'
  | 'MEMBER_REMOVED'
  | 'COMMUNITY_ADMIN_GRANTED'
  | 'COMMUNITY_ADMIN_REVOKED'
  | 'COMMUNITY_APPROVED'
  | 'COMMUNITY_RETURNED'
  | 'COMMUNITY_UNTAGGED';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  /** Заповнено в сповіщеннях про ігри. */
  gameTitle: string | null;
  /** Заповнено в сповіщеннях про спільноти. */
  communityName: string | null;
  /** Гра або стаття, з якої зняли тег спільноти. */
  itemTitle: string | null;
  playerName: string | null;
  previousStartsAt: string | null;
  startsAt: string | null;
  /** Причина відмови, виключення чи скасування, якщо майстер її вказав. */
  reason: string | null;
  url: string;
  readAt: string | null;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  total: number;
  page: number;
  totalPages: number;
}

export async function apiGetNotifications(page = 1): Promise<NotificationPage> {
  return apiFetchAuth<NotificationPage>(`/notifications?page=${page}&take=20`);
}

export async function apiGetUnreadNotifications(): Promise<{ count: number }> {
  return apiFetchAuth<{ count: number }>('/notifications/unread-count');
}

/** Без списку позначає прочитаними всі сповіщення. Повертає, скільки лишилось. */
export async function apiReadNotifications(ids?: string[]): Promise<{ count: number }> {
  return apiFetchAuth<{ count: number }>('/notifications/read', {
    method: 'POST',
    body: JSON.stringify({ ids }),
  });
}
