import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  emptyBannerDocument,
  validateBannerDocument,
  type BannerDocument,
} from './banner-document';

const MAX_SLIDES = 12;

@Injectable()
export class HomeBannerService {
  constructor(private readonly prisma: PrismaService) {}

  /** Опубліковані видимі слайди. Чернетки на сайт не потрапляють. */
  async getPublic() {
    const slides = await this.prisma.homeBannerSlide.findMany({
      where: { visible: true, publishedDocument: { not: Prisma.DbNull } },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, sortOrder: true, publishedDocument: true },
    });
    return slides.map((slide) => ({
      id: slide.id,
      sortOrder: slide.sortOrder,
      document: slide.publishedDocument as unknown as BannerDocument,
    }));
  }

  async listAdmin() {
    return this.prisma.homeBannerSlide.findMany({
      orderBy: { sortOrder: 'asc' },
      select: {
        id: true, sortOrder: true, visible: true, draftDocument: true, publishedDocument: true,
        publishedAt: true, updatedAt: true,
      },
    });
  }

  async getAdmin(id: string) {
    const slide = await this.prisma.homeBannerSlide.findUnique({ where: { id } });
    if (!slide) throw new NotFoundException('Банер не знайдено');
    return slide;
  }

  async create() {
    const count = await this.prisma.homeBannerSlide.count();
    if (count >= MAX_SLIDES) throw new BadRequestException(`Не більше ${MAX_SLIDES} банерів`);
    const last = await this.prisma.homeBannerSlide.aggregate({ _max: { sortOrder: true } });
    return this.prisma.homeBannerSlide.create({
      data: {
        sortOrder: (last._max.sortOrder ?? -1) + 1,
        visible: true,
        draftDocument: emptyBannerDocument() as unknown as Prisma.InputJsonValue,
      },
    });
  }

  async saveDraft(id: string, document: unknown) {
    await this.getAdmin(id);
    const valid = validateBannerDocument(document);
    return this.prisma.homeBannerSlide.update({
      where: { id },
      data: { draftDocument: valid as unknown as Prisma.InputJsonValue },
    });
  }

  async publish(id: string) {
    const slide = await this.getAdmin(id);
    const valid = validateBannerDocument(slide.draftDocument);
    const title = valid.elements.find((element) => element.type === 'text' && element.text?.trim());
    if (!title) throw new BadRequestException('Щоб опублікувати банер, додайте текстовий елемент');
    return this.prisma.homeBannerSlide.update({
      where: { id },
      data: {
        publishedDocument: valid as unknown as Prisma.InputJsonValue,
        publishedAt: new Date(),
      },
    });
  }

  async duplicate(id: string) {
    const slide = await this.getAdmin(id);
    const count = await this.prisma.homeBannerSlide.count();
    if (count >= MAX_SLIDES) throw new BadRequestException(`Не більше ${MAX_SLIDES} банерів`);
    return this.prisma.homeBannerSlide.create({
      data: {
        sortOrder: slide.sortOrder + 1,
        visible: false,
        draftDocument: slide.draftDocument as Prisma.InputJsonValue,
      },
    });
  }

  async updateMeta(id: string, patch: { visible?: boolean; sortOrder?: number }) {
    await this.getAdmin(id);
    if (patch.sortOrder !== undefined && (!Number.isInteger(patch.sortOrder) || patch.sortOrder < 0 || patch.sortOrder > 100)) {
      throw new BadRequestException('Порядок має бути цілим числом від 0 до 100');
    }
    return this.prisma.homeBannerSlide.update({
      where: { id },
      data: {
        ...(patch.visible !== undefined ? { visible: patch.visible } : {}),
        ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
      },
    });
  }

  async reorder(ids: string[]) {
    const slides = await this.prisma.homeBannerSlide.findMany({ select: { id: true } });
    if (ids.length !== slides.length || new Set(ids).size !== ids.length || ids.some((id) => !slides.find((slide) => slide.id === id))) {
      throw new BadRequestException('Список порядку має містити всі банери рівно один раз');
    }
    await this.prisma.$transaction(ids.map((id, index) => this.prisma.homeBannerSlide.update({ where: { id }, data: { sortOrder: index } })));
    return this.listAdmin();
  }

  async remove(id: string) {
    await this.getAdmin(id);
    await this.prisma.homeBannerSlide.delete({ where: { id } });
    return { deleted: true };
  }
}
