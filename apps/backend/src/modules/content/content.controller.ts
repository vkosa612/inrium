import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { SkipResponseWrap } from '../../common/decorators/skip-response-wrap.decorator';
import { AllowRight } from '../auth/decorators/allow-right.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { ContentService } from './content.service';
import { AdminContentQueryDto } from './dto/admin-content-query.dto';
import { ContentQueryDto } from './dto/content-query.dto';
import { CreateContentDto } from './dto/create-content.dto';
import { UpdateContentDto } from './dto/update-content.dto';
import {
  ContentItemDto,
  ContentItemFullDto,
  ContentListDto,
  ManagedContentDto,
  ManagedContentListDto,
} from './dto/content-response.dto';

@ApiTags('content')
@RefreshesPages('content')
@Controller('content')
export class ContentController {
  constructor(private readonly contentService: ContentService) {}

  // ── Public reads (declared before parameterized routes) ─────────────────────

  @Public()
  @Get()
  @ApiOperation({ summary: 'List published content' })
  list(@Query() query: ContentQueryDto): Promise<ContentListDto> {
    return this.contentService.list(query);
  }

  @Public()
  @Get('featured')
  @ApiOperation({ summary: 'Featured published content' })
  featured(): Promise<ContentItemDto[]> {
    return this.contentService.featured();
  }

  // ── Admin reads ─────────────────────────────────────────────────────────────

  @Get('admin/list')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @ApiOperation({ summary: 'Admin: list all content (any status)' })
  adminList(@Query() query: AdminContentQueryDto): Promise<ManagedContentListDto> {
    return this.contentService.adminList(query);
  }

  @Get('admin/:id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @ApiOperation({ summary: 'Admin: get content by ID (any status)' })
  findByIdAdmin(@Param('id') id: string): Promise<ManagedContentDto> {
    return this.contentService.findByIdAdmin(id);
  }

  // ── Blog authors ────────────────────────────────────────────────────────────

  @Get('my/articles')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @AllowRight('isAuthor')
  @ApiOperation({ summary: 'Author: own articles (any status)' })
  myArticles(@Query() query: AdminContentQueryDto, @CurrentUser() user: UserPublic): Promise<ManagedContentListDto> {
    return this.contentService.myArticles(query, user);
  }

  @Get('my/articles/:id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @AllowRight('isAuthor')
  @ApiOperation({ summary: 'Author: own article by ID (any status)' })
  myArticle(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<ManagedContentDto> {
    return this.contentService.myArticle(id, user);
  }

  // ── CMS mutations ───────────────────────────────────────────────────────────

  @Post()
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @AllowRight('isAuthor')
  @ApiOperation({ summary: 'Create content item' })
  @ApiResponse({ status: 409, description: 'Slug already taken' })
  create(
    @Body() dto: CreateContentDto,
    @CurrentUser() user: UserPublic,
  ): Promise<ManagedContentDto> {
    return this.contentService.create(dto, user);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @AllowRight('isAuthor')
  @ApiOperation({ summary: 'Update content item' })
  update(@Param('id') id: string, @Body() dto: UpdateContentDto, @CurrentUser() user: UserPublic): Promise<ManagedContentDto> {
    return this.contentService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @AllowRight('isAuthor')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipResponseWrap()
  @ApiOperation({ summary: 'Delete content item' })
  remove(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<void> {
    return this.contentService.remove(id, user);
  }

  // ── Public single (MUST be last — parameterized) ────────────────────────────

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Get published content by slug' })
  findBySlug(@Param('slug') slug: string): Promise<ContentItemFullDto> {
    return this.contentService.findBySlug(slug);
  }
}
