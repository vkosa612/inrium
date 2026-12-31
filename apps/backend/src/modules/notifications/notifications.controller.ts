import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { ReadNotificationsDto } from './dto/read-notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List current user notifications, newest first' })
  list(@CurrentUser() user: UserPublic, @Query() { page = 1, take = 12 }: PaginationQueryDto) {
    return this.notifications.list(user.id, page, take);
  }

  @Get('unread-count')
  @ApiOperation({ summary: 'Count unread notifications' })
  unreadCount(@CurrentUser() user: UserPublic) {
    return this.notifications.unreadCount(user.id);
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark own notifications as read' })
  markRead(@CurrentUser() user: UserPublic, @Body() dto: ReadNotificationsDto) {
    return this.notifications.markRead(user.id, dto.ids);
  }
}
