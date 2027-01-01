import { Module } from '@nestjs/common';
import { AdminActionsModule } from '../admin-actions/admin-actions.module';
import { UploadsModule } from '../uploads/uploads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { AdminGamesController } from './admin-games.controller';
import { GameEventsService } from './game-events.service';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';

@Module({
  imports: [UploadsModule, NotificationsModule, AdminActionsModule],
  controllers: [GamesController, AdminGamesController],
  providers: [GamesService, GameEventsService],
  exports: [GamesService, GameEventsService],
})
export class GamesModule {}
