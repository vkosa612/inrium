import { Body, Controller, Get, Header, HttpCode, HttpStatus, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequiredReasonDto } from '../../common/dto/required-reason.dto';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { AllowRight } from '../auth/decorators/allow-right.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { ApproveGameDto } from './dto/approve-game.dto';
import { PageQueryDto } from './dto/page-query.dto';
import { ResolveReportsDto } from './dto/resolve-reports.dto';
import { ReportsService } from './reports.service';
import { ModerationService } from './moderation.service';
import { ModerationSummaryDto, ReportGroupListDto, ReviewGameListDto } from './dto/moderation-response.dto';

@ApiTags('moderation')
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@AllowRight('isModerator')
@Controller('moderation')
export class ModerationController {
  constructor(
    private readonly moderation: ModerationService,
    private readonly reports: ReportsService,
  ) {}

  @Get('summary')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Moderator: how much is waiting' })
  summary(@CurrentUser() user: UserPublic): Promise<ModerationSummaryDto> {
    return this.moderation.summary(user);
  }

  @Get('games')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Moderator: games waiting for review, oldest first' })
  games(@Query() query: PageQueryDto): Promise<ReviewGameListDto> {
    return this.moderation.gameQueue(query);
  }

  @Post('games/:id/approve')
  @HttpCode(HttpStatus.OK)
  @RefreshesPages('games')
  @ApiOperation({ summary: 'Moderator: publish the game or confirm its changed text' })
  approve(@Param('id') id: string, @Body() dto: ApproveGameDto, @CurrentUser() user: UserPublic): Promise<void> {
    return this.moderation.approveGame(id, user, dto.updatedAt);
  }

  @Post('games/:id/return')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Moderator: send the game back to its master with a reason' })
  sendBack(@Param('id') id: string, @Body() dto: RequiredReasonDto, @CurrentUser() user: UserPublic): Promise<void> {
    return this.moderation.returnGame(id, user, dto.reason);
  }

  @Post('games/:id/remove')
  @HttpCode(HttpStatus.OK)
  @RefreshesPages('games')
  @ApiOperation({ summary: 'Moderator: take the game off the site for good' })
  remove(@Param('id') id: string, @Body() dto: RequiredReasonDto, @CurrentUser() user: UserPublic): Promise<void> {
    return this.moderation.removeGame(id, user, dto.reason);
  }

  @Get('reports')
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Moderator: open reports grouped by game or profile' })
  reportQueue(@Query() query: PageQueryDto, @CurrentUser() user: UserPublic): Promise<ReportGroupListDto> {
    return this.reports.queue(user, query);
  }

  @Post('reports/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Moderator: close all open reports on one game or profile' })
  resolveReports(@Body() dto: ResolveReportsDto, @CurrentUser() user: UserPublic): Promise<void> {
    return this.reports.resolve(user, dto);
  }
}
