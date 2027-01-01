import { ApiPropertyOptional } from '@nestjs/swagger';
import { CommunityMemberStatus } from '@prisma/client';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { PageQueryDto } from '../../moderation/dto/page-query.dto';

const LISTED = [CommunityMemberStatus.PENDING, CommunityMemberStatus.MEMBER];

export class CommunityMembersQueryDto extends PageQueryDto {
  @ApiPropertyOptional({ enum: LISTED, default: CommunityMemberStatus.MEMBER })
  @IsOptional()
  @IsIn(LISTED)
  status?: CommunityMemberStatus;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}
