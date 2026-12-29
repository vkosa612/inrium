import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { GameEventsService } from './game-events.service';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';

@Module({
  imports: [UploadsModule, NotificationsModule],
  controllers: [GamesController],
  providers: [GamesService, GameEventsService],
  exports: [GamesService],
})
export class GamesModule {}
