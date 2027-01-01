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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { SkipResponseWrap } from '../../common/decorators/skip-response-wrap.decorator';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { AccountLimit } from '../../common/security/account-limit.guard';
import { RequiredReasonDto } from '../../common/dto/required-reason.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { ApplyGameDto } from '../games/dto/apply-game.dto';
import { ReasonDto } from '../games/dto/reason.dto';
import { ApproveGameDto } from '../moderation/dto/approve-game.dto';
import { PageQueryDto } from '../moderation/dto/page-query.dto';
import { readUploadedFile } from '../uploads/read-upload';
import { CommunityMembersService } from './community-members.service';
import { CommunityProposalsService } from './community-proposals.service';
import { CommunityMembersQueryDto } from './dto/community-members-query.dto';
import { CommunityPageDto, CommunityProposalDto } from './dto/community-proposal.dto';
import { CreateCommunityDto } from './dto/create-community.dto';
import { CommunityQueryDto } from './dto/community-query.dto';
import { UpdateCommunityDto } from './dto/update-community.dto';
import { CommunitiesService } from './communities.service';
import {
  AdminCommunityDto,
  CommunityAdminDto,
  CommunityCoverResponseDto,
  CommunityDetailDto,
  CommunityDto,
  CommunityListDto,
  CommunityMemberListDto,
  CommunityProposalStateDto,
  ManagedCommunityDto,
  MemberStatusDto,
  MembershipResponseDto,
  MyCommunitiesDto,
  WaitingProposalListDto,
} from './dto/community-response.dto';

@ApiTags('communities')
@RefreshesPages('communities')
@Controller('communities')
export class CommunitiesController {
  constructor(
    private readonly communitiesService: CommunitiesService,
    private readonly members: CommunityMembersService,
    private readonly proposals: CommunityProposalsService,
  ) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'List published communities' })
  list(@Query() query: CommunityQueryDto): Promise<CommunityListDto> {
    return this.communitiesService.list(query);
  }

  @Get('admin/list')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: list all communities' })
  adminList(): Promise<AdminCommunityDto[]> {
    return this.communitiesService.adminList();
  }

  @Get('admin/proposals')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: communities proposed by users, oldest first' })
  proposalQueue(@Query() query: PageQueryDto): Promise<WaitingProposalListDto> {
    return this.proposals.queue(query);
  }

  @Get('my/list')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Communities I belong to or asked to join, and my open proposals' })
  mine(@CurrentUser() user: UserPublic): Promise<MyCommunitiesDto> {
    return this.members.listMine(user);
  }

  @Post('proposals')
  @AccountLimit('community-proposal', 5)
  @RefreshesPages()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Propose a new community (hidden until the site admin approves it)' })
  propose(@Body() dto: CommunityProposalDto, @CurrentUser() user: UserPublic): Promise<CommunityProposalStateDto> {
    return this.proposals.create(dto, user);
  }

  @Get('proposals/:id')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'My open proposal' })
  myProposal(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<CommunityProposalStateDto> {
    return this.proposals.findOwn(id, user);
  }

  @Patch('proposals/:id')
  @RefreshesPages()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fix my proposal and send it for review again' })
  updateProposal(@Param('id') id: string, @Body() dto: CommunityProposalDto, @CurrentUser() user: UserPublic): Promise<CommunityProposalStateDto> {
    return this.proposals.update(id, dto, user);
  }

  @Public()
  @Get(':slug')
  @ApiOperation({ summary: 'Get community by slug' })
  findBySlug(@Param('slug') slug: string): Promise<CommunityDetailDto> {
    return this.communitiesService.findBySlug(slug);
  }

  @Post()
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Create community (ADMIN)' })
  create(@Body() dto: CreateCommunityDto): Promise<CommunityDto> {
    return this.communitiesService.create(dto);
  }

  @Patch(':id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Update community (ADMIN)' })
  @RefreshesPages('communities', 'games', 'content')
  update(@Param('id') id: string, @Body() dto: UpdateCommunityDto): Promise<CommunityDto> {
    return this.communitiesService.update(id, dto);
  }

  @Delete(':id')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.NO_CONTENT)
  @SkipResponseWrap()
  @ApiOperation({ summary: 'Delete community (ADMIN)' })
  @RefreshesPages('communities', 'games', 'content')
  remove(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<void> {
    return this.communitiesService.remove(id, user);
  }

  @Post(':id/approve')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: publish a proposed community, its author becomes the first community admin' })
  approveProposal(@Param('id') id: string, @Body() dto: ApproveGameDto, @CurrentUser() user: UserPublic): Promise<void> {
    return this.proposals.approve(id, dto.updatedAt, user);
  }

  @Post(':id/return')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @RefreshesPages()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: send a proposed community back to its author with a reason' })
  returnProposal(@Param('id') id: string, @Body() dto: RequiredReasonDto, @CurrentUser() user: UserPublic): Promise<void> {
    return this.proposals.sendBack(id, dto.reason, user);
  }

  @Put(':id/admins/:userId')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: make a user the admin of this community' })
  grantAdmin(@Param('id') id: string, @Param('userId') userId: string, @CurrentUser() user: UserPublic): Promise<CommunityAdminDto> {
    return this.members.grantAdmin(id, userId, user);
  }

  @Delete(':id/admins/:userId')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: take the community admin right away, the person stays a member' })
  revokeAdmin(@Param('id') id: string, @Param('userId') userId: string, @CurrentUser() user: UserPublic): Promise<CommunityAdminDto> {
    return this.members.revokeAdmin(id, userId, user);
  }

  // ── Людина ─────────────────────────────────────────────────────────────────

  @Get(':id/membership')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'My place in this community' })
  myMembership(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<MembershipResponseDto> {
    return this.members.myMembership(id, user);
  }

  @Post(':id/join')
  @AccountLimit('community-join', 10)
  @RefreshesPages()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Ask to join the community' })
  join(@Param('id') id: string, @Body() dto: ApplyGameDto, @CurrentUser() user: UserPublic): Promise<MembershipResponseDto> {
    return this.members.join(id, user, dto?.message);
  }

  @Post(':id/leave')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Leave the community or withdraw my request' })
  leave(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<MembershipResponseDto> {
    return this.members.leave(id, user);
  }

  // ── Керування: адмін спільноти або адмін сайту ─────────────────────────────

  @Get(':id/manage')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: community with counters' })
  findForManage(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<ManagedCommunityDto> {
    return this.communitiesService.findForManage(id, user);
  }

  @Get(':id/members')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: members or waiting requests' })
  listMembers(@Param('id') id: string, @Query() query: CommunityMembersQueryDto, @CurrentUser() user: UserPublic): Promise<CommunityMemberListDto> {
    return this.members.list(id, user, query);
  }

  @Post(':id/members/:userId/approve')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: accept a request' })
  approveMember(@Param('id') id: string, @Param('userId') userId: string, @CurrentUser() user: UserPublic): Promise<MemberStatusDto> {
    return this.members.approve(id, userId, user);
  }

  @Post(':id/members/:userId/reject')
  @RefreshesPages()
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: decline a request' })
  rejectMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: UserPublic,
  ): Promise<MemberStatusDto> {
    return this.members.reject(id, userId, user, dto?.reason);
  }

  @Post(':id/members/:userId/remove')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: remove a member' })
  removeMember(
    @Param('id') id: string,
    @Param('userId') userId: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: UserPublic,
  ): Promise<MemberStatusDto> {
    return this.members.remove(id, userId, user, dto?.reason);
  }

  @Patch(':id/page')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: change the description and cover framing' })
  updatePage(@Param('id') id: string, @Body() dto: CommunityPageDto, @CurrentUser() user: UserPublic): Promise<CommunityDto> {
    return this.communitiesService.updatePage(id, dto, user);
  }

  @Post(':id/cover')
  @AccountLimit('upload', 20)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Upload the cover (community admin, or the author of an open proposal)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  async uploadCover(@Param('id') id: string, @Req() req: FastifyRequest, @CurrentUser() user: UserPublic): Promise<CommunityCoverResponseDto> {
    return this.communitiesService.uploadCover(id, await readUploadedFile(req), user);
  }

  @Post(':id/games/:gameId/untag')
  @RefreshesPages('communities', 'games')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: take the community tag off a game' })
  untagGame(
    @Param('id') id: string,
    @Param('gameId') gameId: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: UserPublic,
  ): Promise<void> {
    return this.communitiesService.untag(id, 'game', gameId, user, dto?.reason);
  }

  @Post(':id/articles/:articleId/untag')
  @RefreshesPages('communities', 'content')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Community admin: take the community tag off an article' })
  untagArticle(
    @Param('id') id: string,
    @Param('articleId') articleId: string,
    @Body() dto: ReasonDto,
    @CurrentUser() user: UserPublic,
  ): Promise<void> {
    return this.communitiesService.untag(id, 'article', articleId, user, dto?.reason);
  }
}
