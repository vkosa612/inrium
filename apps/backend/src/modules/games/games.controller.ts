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
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { SkipResponseWrap } from '../../common/decorators/skip-response-wrap.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AccountLimit } from '../../common/security/account-limit.guard';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { readUploadedFile } from '../uploads/read-upload';
import { ApplyGameDto } from './dto/apply-game.dto';
import { ReasonDto } from './dto/reason.dto';
import { CreateGameDto } from './dto/create-game.dto';
import { GameQueryDto } from './dto/game-query.dto';
import { UpdateGameDto } from './dto/update-game.dto';
import { GamesService } from './games.service';
import {
  ApplicationDto,
  CancelledGameStateDto,
  CreatedGameDto,
  DecidedApplicationDto,
  GameApplicationDto,
  GameCoverResponseDto,
  GameDetailDto,
  GameListDto,
  ManagedGameDto,
  MyApplicationDto,
  MyGameApplicationResponseDto,
  MyGameDto,
  OwnGameDto,
  PublishingDto,
} from './dto/game-response.dto';

/** Керувати грою може її власник або адмін (перевіряє сервіс), навіть якщо роль майстра вже забрали. */
@ApiTags('games')
@RefreshesPages('games')
@Controller('games')
export class GamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List public games' })
  list(@Query() query: GameQueryDto): Promise<GameListDto> {
    return this.gamesService.list(query);
  }

  @Get('my/games')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List games managed by current user (or all for ADMIN)' })
  listMyGames(@CurrentUser() user: UserPublic): Promise<MyGameDto[]> {
    return this.gamesService.listMyGames(user);
  }

  @Get('my/publishing')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Whether new games of the current user are reviewed before publication' })
  publishing(@CurrentUser() user: UserPublic): Promise<PublishingDto> {
    return this.gamesService.publishing(user);
  }

  @Get('my/applications')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List current user game applications' })
  listMyApplications(@CurrentUser() user: UserPublic): Promise<MyApplicationDto[]> {
    return this.gamesService.listMyApplications(user);
  }

  @Get('by-id/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get game by ID for management (owner or admin)' })
  findByIdForManage(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<ManagedGameDto> {
    return this.gamesService.findByIdForManage(id, user);
  }

  @Get('by-id/:id/applications')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List applications for a game (owner or admin)' })
  listGameApplications(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<GameApplicationDto[]> {
    return this.gamesService.listGameApplications(id, user);
  }

  @Get('by-id/:id/my-application')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get current user application for a game' })
  getMyApplication(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<MyGameApplicationResponseDto> {
    return this.gamesService.getMyApplicationForGame(id, user);
  }

  @Post()
  @AccountLimit('create-game', 10)
  @ApiBearerAuth()
  @Roles(UserRole.GAME_MASTER, UserRole.ADMIN)
  @ApiOperation({ summary: 'Create game session' })
  create(@Body() dto: CreateGameDto, @CurrentUser() user: UserPublic): Promise<CreatedGameDto> {
    return this.gamesService.create(dto, user);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update game (owner or admin)' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateGameDto,
    @CurrentUser() user: UserPublic,
  ): Promise<OwnGameDto> {
    return this.gamesService.update(id, dto, user);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipResponseWrap()
  @ApiOperation({ summary: 'Delete game without applications (owner or admin)' })
  remove(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<void> {
    return this.gamesService.remove(id, user);
  }

  @Post(':id/cancel')
  @ApiBearerAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel game for good, keeping applications (owner or admin)' })
  cancelGame(@Param('id') id: string, @Body() dto: ReasonDto, @CurrentUser() user: UserPublic): Promise<CancelledGameStateDto> {
    return this.gamesService.cancel(id, user, dto?.reason);
  }

  @Post(':id/cover')
  @AccountLimit('upload', 20)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload cover image for own game (GM owner or ADMIN)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async uploadCover(
    @Param('id') id: string,
    @Req() req: FastifyRequest,
    @CurrentUser() user: UserPublic,
  ): Promise<GameCoverResponseDto> {
    return this.gamesService.uploadCover(id, await readUploadedFile(req), user);
  }

  @Post(':id/apply')
  @AccountLimit('apply', 10)
  @RefreshesPages()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Apply to join a game' })
  apply(
    @Param('id') id: string,
    @Body() dto: ApplyGameDto,
    @CurrentUser() user: UserPublic,
  ): Promise<ApplicationDto> {
    return this.gamesService.apply(id, user, dto);
  }

  @Patch(':id/applications/:appId/approve')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Approve application' })
  approve(
    @Param('id') id: string,
    @Param('appId') appId: string,
    @CurrentUser() user: UserPublic,
  ): Promise<DecidedApplicationDto> {
    return this.gamesService.updateApplication(id, appId, 'approve', user);
  }

  @Patch(':id/applications/:appId/reject')
  @RefreshesPages()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reject application' })
  reject(
    @Param('id') id: string,
    @Param('appId') appId: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: UserPublic,
  ): Promise<DecidedApplicationDto> {
    return this.gamesService.updateApplication(id, appId, 'reject', user, dto?.reason);
  }

  @Patch(':id/applications/:appId/cancel')
  @RefreshesPages()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Cancel own application' })
  cancel(
    @Param('id') id: string,
    @Param('appId') appId: string,
    @CurrentUser() user: UserPublic,
  ): Promise<DecidedApplicationDto> {
    return this.gamesService.updateApplication(id, appId, 'cancel', user);
  }

  @Patch(':id/applications/:appId/remove')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove approved player from game (master or admin)' })
  removePlayer(
    @Param('id') id: string,
    @Param('appId') appId: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: UserPublic,
  ): Promise<DecidedApplicationDto> {
    return this.gamesService.removeApplication(id, appId, user, dto?.reason);
  }

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Get game by slug' })
  findBySlug(@Param('slug') slug: string): Promise<GameDetailDto> {
    return this.gamesService.findBySlug(slug);
  }
}
