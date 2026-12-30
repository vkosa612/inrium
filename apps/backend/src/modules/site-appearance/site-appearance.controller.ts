import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { RefreshesPages } from '../../common/page-cache/refreshes-pages';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { UpdateSiteAppearanceDto } from './dto/update-site-appearance.dto';
import { SiteAppearanceService } from './site-appearance.service';

@ApiTags('site-appearance')
@RefreshesPages('appearance')
@Controller('site-appearance')
export class SiteAppearanceController {
  constructor(private readonly siteAppearanceService: SiteAppearanceService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Public site appearance, including side-strip background' })
  getPublic() {
    return this.siteAppearanceService.get();
  }

  @Get('admin')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @ApiOperation({ summary: 'Admin: current site appearance' })
  getAdmin() {
    return this.siteAppearanceService.get();
  }

  @Patch('admin')
  @ApiBearerAuth()
  @Roles(UserRole.ADMIN, UserRole.EDITOR)
  @ApiOperation({ summary: 'Admin: update side-strip background' })
  update(@Body() dto: UpdateSiteAppearanceDto) {
    return this.siteAppearanceService.update(dto);
  }
}
