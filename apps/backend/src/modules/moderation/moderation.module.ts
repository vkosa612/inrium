import { Module } from '@nestjs/common';
import { AdminActionsModule } from '../admin-actions/admin-actions.module';
import { GamesModule } from '../games/games.module';
import { ModerationController } from './moderation.controller';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';
import { ModerationService } from './moderation.service';

@Module({
  imports: [GamesModule, AdminActionsModule],
  controllers: [ModerationController, ReportsController],
  providers: [ModerationService, ReportsService],
})
export class ModerationModule {}
