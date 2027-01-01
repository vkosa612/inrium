import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { ReorderBannerSlidesDto, SaveBannerDraftDto, UpdateBannerSlideDto } from './dto/banner-slide.dto';
import { HomeBannerService } from './home-banner.service';
import {
  AdminBannerSlideDto,
  BannerSlideDeletedDto,
  BannerSlideDto,
  SavedBannerSlideDto,
} from './dto/banner-response.dto';

@ApiTags('home-banner')
@RefreshesPages('home')
@Controller('home-banner')
export class HomeBannerController {
  constructor(private readonly homeBannerService: HomeBannerService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Published visible homepage banner slides' })
  getPublic(): Promise<BannerSlideDto[]> {
    return this.homeBannerService.getPublic();
  }

  @Get('admin')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @ApiOperation({ summary: 'Admin: all banner slides, including drafts' })
  listAdmin(): Promise<AdminBannerSlideDto[]> {
    return this.homeBannerService.listAdmin();
  }

  @Post('admin')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  create(): Promise<SavedBannerSlideDto> {
    return this.homeBannerService.create();
  }

  @Put('admin/reorder')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  reorder(@Body() dto: ReorderBannerSlidesDto): Promise<AdminBannerSlideDto[]> {
    return this.homeBannerService.reorder(dto.ids);
  }

  @Get('admin/:id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  getAdmin(@Param('id') id: string): Promise<SavedBannerSlideDto> {
    return this.homeBannerService.getAdmin(id);
  }

  @Put('admin/:id/draft')
  @RefreshesPages()
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  saveDraft(@Param('id') id: string, @Body() dto: SaveBannerDraftDto): Promise<SavedBannerSlideDto> {
    return this.homeBannerService.saveDraft(id, dto.document);
  }

  @Post('admin/:id/publish')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  publish(@Param('id') id: string): Promise<SavedBannerSlideDto> {
    return this.homeBannerService.publish(id);
  }

  @Post('admin/:id/duplicate')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  duplicate(@Param('id') id: string): Promise<SavedBannerSlideDto> {
    return this.homeBannerService.duplicate(id);
  }

  @Patch('admin/:id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  updateMeta(@Param('id') id: string, @Body() dto: UpdateBannerSlideDto): Promise<SavedBannerSlideDto> {
    return this.homeBannerService.updateMeta(id, dto);
  }

  @Delete('admin/:id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  remove(@Param('id') id: string): Promise<BannerSlideDeletedDto> {
    return this.homeBannerService.remove(id);
  }
}
