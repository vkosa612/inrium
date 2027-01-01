import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { GameEmailsService } from './game-emails.service';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, GameEmailsService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
