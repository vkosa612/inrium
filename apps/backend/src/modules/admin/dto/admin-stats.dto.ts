export class ContentStatsDto {
  total!: number;
  published!: number;
  drafts!: number;
  news!: number;
  articles!: number;
}

export class UserStatsDto {
  total!: number;
  blocked!: number;
}

export class AdminStatsDto {
  content!: ContentStatsDto;
  systems!: number;
  communities!: number;
  games!: number;
  /** null для редактора: кількість акаунтів бачить лише ADMIN. */
  users!: UserStatsDto | null;
  generatedAt!: string;
}
