import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminActionsService } from './admin-actions.service';
import { AdminActionQueryDto } from './dto/admin-action-query.dto';
import { AdminActionListDto } from './dto/admin-action-response.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/actions')
export class AdminActionsController {
  constructor(private readonly actions: AdminActionsService) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Admin: action log, newest first' })
  list(@Query() query: AdminActionQueryDto): Promise<AdminActionListDto> {
    return this.actions.list(query);
  }
}
