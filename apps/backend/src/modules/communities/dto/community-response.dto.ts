import { CommunityMemberStatus, GameReviewStatus } from '@prisma/client';
import { CommunityTagDto, CoverFrameDto, PageDto, PaginatedDto, PersonDto, PersonNameDto } from '../../../common/dto/responses.dto';
import { UploadedImageDto } from '../../uploads/dto/uploaded-image.dto';

/** Спільнота на головній. */
export class CommunityCardDto extends CoverFrameDto {
  id!: string;
  name!: string;
  slug!: string;
  description!: string;
  coverImageUrl!: string | null;
}

export class CommunityDto extends CommunityCardDto {
  isPublished!: boolean;
  createdAt!: Date;
  updatedAt!: Date;
}

export class PublicCommunityDto extends CommunityDto {
  memberCount!: number;
}

export class CommunityListDto extends PaginatedDto {
  items!: PublicCommunityDto[];
}

export class CommunityDetailDto extends PublicCommunityDto {
  /** false, якщо в спільноти немає адміна, який прийме заявку. */
  acceptsRequests!: boolean;
}

export class ManagedCommunityDto extends PublicCommunityDto {
  pendingCount!: number;
}

export class AdminCommunityDto extends ManagedCommunityDto {
  adminCount!: number;
}

export class CommunityCoverResponseDto extends CommunityDto {
  upload!: UploadedImageDto;
}

export class CommunityProposalStateDto extends CommunityCardDto {
  reviewStatus!: GameReviewStatus;
  reviewReason!: string | null;
  updatedAt!: Date;
}

export class WaitingProposalDto extends CommunityProposalStateDto {
  proposedBy!: PersonNameDto | null;
}

export class WaitingProposalListDto extends PageDto {
  limit!: number;
  items!: WaitingProposalDto[];
}

export class MembershipDto {
  status!: CommunityMemberStatus;
  isAdmin!: boolean;
}

export class MembershipResponseDto {
  membership!: MembershipDto | null;
}

export class MemberStatusDto {
  status!: CommunityMemberStatus;
}

export class CommunityAdminDto {
  isAdmin!: boolean;
}

export class MyCommunityTagDto extends CommunityTagDto {
  isPublished!: boolean;
}

export class MyCommunityDto extends MembershipDto {
  community!: MyCommunityTagDto;
  /** Скільки заявок чекає; завжди 0, якщо людина не адмін спільноти. */
  pendingCount!: number;
}

export class MyProposalDto {
  id!: string;
  name!: string;
  reviewStatus!: GameReviewStatus;
  reviewReason!: string | null;
}

export class MyCommunitiesDto {
  memberships!: MyCommunityDto[];
  proposals!: MyProposalDto[];
}

export class CommunityMemberDto extends MembershipDto {
  message!: string | null;
  updatedAt!: Date;
  user!: PersonDto;
}

export class CommunityMemberListDto extends PageDto {
  limit!: number;
  items!: CommunityMemberDto[];
}
