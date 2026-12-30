import { Module } from '@nestjs/common';
import { UploadsModule } from '../uploads/uploads.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { GamesController } from './games.controller';
import { GamesService } from './games.service';

@Module({
  imports: [UploadsModule, NotificationsModule],
  controllers: [GamesController],
  providers: [GamesService],
  exports: [GamesService],
})
export class GamesModule {}
