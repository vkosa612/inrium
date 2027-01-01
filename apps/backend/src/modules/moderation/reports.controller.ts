import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AccountLimit } from '../../common/security/account-limit.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { UserPublic } from '../auth/types/auth-response.type';
import { CreateReportDto } from './dto/create-report.dto';
import { ReportsService } from './reports.service';
import { CreatedReportDto } from './dto/moderation-response.dto';

@ApiTags('reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Post()
  @AccountLimit('report', 5)
  @ApiOperation({ summary: 'Report a public game or profile' })
  create(@Body() dto: CreateReportDto, @CurrentUser() user: UserPublic): Promise<CreatedReportDto> {
    return this.reports.create(user, dto);
  }
}
