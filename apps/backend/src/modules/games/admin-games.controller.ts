import { Controller, Get, Header, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { AdminGameQueryDto } from './dto/admin-game-query.dto';
import { GamesService } from './games.service';
import { AdminGameListDto } from './dto/game-response.dto';

@ApiTags('admin')
@ApiBearerAuth()
@Controller('admin/games')
export class AdminGamesController {
  constructor(private readonly gamesService: GamesService) {}

  @Get()
  @Roles(UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({ summary: 'Admin: all games, drafts and removed ones included' })
  list(@Query() query: AdminGameQueryDto): Promise<AdminGameListDto> {
    return this.gamesService.adminList(query);
  }
}
