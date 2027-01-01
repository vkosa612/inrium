import { Module } from '@nestjs/common';
import { AdminActionsModule } from '../admin-actions/admin-actions.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { UploadsModule } from '../uploads/uploads.module';
import { CommunitiesController } from './communities.controller';
import { CommunitiesService } from './communities.service';
import { CommunityEventsService } from './community-events.service';
import { CommunityMembersService } from './community-members.service';
import { CommunityProposalsService } from './community-proposals.service';

@Module({
  imports: [UploadsModule, NotificationsModule, AdminActionsModule],
  controllers: [CommunitiesController],
  providers: [CommunitiesService, CommunityMembersService, CommunityProposalsService, CommunityEventsService],
  exports: [CommunityMembersService],
})
export class CommunitiesModule {}
