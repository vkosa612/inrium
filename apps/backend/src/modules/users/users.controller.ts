import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RequiredReasonDto } from '../../common/dto/required-reason.dto';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { ChangePasswordDto } from './dto/change-password.dto';
import { DeleteAccountDto } from './dto/delete-account.dto';
import { AdminUserQueryDto } from './dto/admin-user-query.dto';
import { AdminUpdateRightsDto } from './dto/admin-update-rights.dto';
import { AdminUpdateRoleDto } from './dto/admin-update-role.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UsersService } from './users.service';
import { MessageDto } from '../../common/dto/responses.dto';
import { AccountDto } from '../auth/dto/auth-response.dto';
import {
  AdminUserDto,
  AdminUserListDto,
  BlockPreviewDto,
  DeletionPreviewDto,
  PublicProfileDto,
} from './dto/user-response.dto';

@ApiTags('users')
@ApiBearerAuth()
@RefreshesPages('users')
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Patch('me')
  @ApiOperation({ summary: 'Update own profile (displayName, bio, avatarUrl, gameEmailsEnabled)' })
  updateMe(@CurrentUser() user: UserPublic, @Body() dto: UpdateProfileDto): Promise<AccountDto> {
    return this.usersService.updateProfile(user.id, dto);
  }

  @Post('me/change-password')
  @RefreshesPages()
  @ApiOperation({ summary: 'Change password and revoke all refresh sessions' })
  changePassword(@CurrentUser() user: UserPublic, @Body() dto: ChangePasswordDto): Promise<MessageDto> {
    return this.usersService.changePassword(user.id, dto);
  }

  @Get('me/deletion-preview')
  @ApiOperation({ summary: 'What deleting own account will do to games and applications' })
  deletionPreview(@CurrentUser() user: UserPublic): Promise<DeletionPreviewDto> {
    return this.usersService.accountDeletionPreview(user.id);
  }

  @Post('me/delete-account')
  // Майбутні ігри майстра скасовуються, а в зіграних змінюється його ім'я.
  @RefreshesPages('users', 'games', 'content', 'communities')
  @ApiOperation({ summary: 'Permanently delete own account (personal data erased, played games kept)' })
  deleteAccount(@CurrentUser() user: UserPublic, @Body() dto: DeleteAccountDto): Promise<MessageDto> {
    return this.usersService.deleteAccount(user.id, dto);
  }

  @Get()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: list users' })
  adminList(@Query() query: AdminUserQueryDto): Promise<AdminUserListDto> {
    return this.usersService.adminList(query);
  }

  @Get(':id/block-preview')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: what blocking the account will do to games and applications' })
  blockPreview(@Param('id') id: string): Promise<BlockPreviewDto> {
    return this.usersService.blockPreview(id);
  }

  @Post(':id/block')
  @RefreshesPages('users', 'games', 'content', 'communities')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: block account, cancel its upcoming games' })
  block(@Param('id') id: string, @Body() dto: RequiredReasonDto, @CurrentUser() user: UserPublic): Promise<AdminUserDto> {
    return this.usersService.block(user, id, dto.reason);
  }

  @Post(':id/unblock')
  @RefreshesPages('users', 'games', 'communities')
  @Roles(UserRole.ADMIN)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Admin: let the account sign in again (cancelled games stay cancelled)' })
  unblock(@Param('id') id: string, @CurrentUser() user: UserPublic): Promise<AdminUserDto> {
    return this.usersService.unblock(user, id);
  }

  @Patch(':id/role')
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: update user role' })
  adminUpdateRole(@Param('id') id: string, @Body() dto: AdminUpdateRoleDto, @CurrentUser() user: UserPublic): Promise<AdminUserDto> {
    return this.usersService.adminUpdateRole(user, id, dto.role);
  }

  @Patch(':id/rights')
  @RefreshesPages()
  @Roles(UserRole.ADMIN)
  @ApiOperation({ summary: 'Admin: grant or revoke extra rights without changing the role' })
  adminUpdateRights(@Param('id') id: string, @Body() dto: AdminUpdateRightsDto, @CurrentUser() user: UserPublic): Promise<AdminUserDto> {
    return this.usersService.adminUpdateRights(user, id, dto);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Public user profile (no email)' })
  getPublicProfile(@Param('id') id: string): Promise<PublicProfileDto> {
    return this.usersService.getPublicProfile(id);
  }
}
