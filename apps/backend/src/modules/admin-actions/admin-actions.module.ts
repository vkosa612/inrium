import { Module } from '@nestjs/common';
import { AdminActionsController } from './admin-actions.controller';
import { AdminActionsService } from './admin-actions.service';

@Module({
  controllers: [AdminActionsController],
  providers: [AdminActionsService],
  exports: [AdminActionsService],
})
export class AdminActionsModule {}
