import { HomePageBlockType } from '@prisma/client';

export class HomeBlockDto {
  id!: string;
  type!: HomePageBlockType;
  title!: string;
  subtitle!: string | null;
  position!: number;
  enabled!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}
