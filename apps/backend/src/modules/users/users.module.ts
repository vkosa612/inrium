import { Module } from '@nestjs/common';
import { AdminActionsModule } from '../admin-actions/admin-actions.module';
import { CommunitiesModule } from '../communities/communities.module';
import { GamesModule } from '../games/games.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  imports: [GamesModule, CommunitiesModule, AdminActionsModule],
  controllers: [UsersController],
  providers: [UsersService],
})
export class UsersModule {}
