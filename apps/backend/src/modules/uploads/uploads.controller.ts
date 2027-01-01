import { Controller, Post, Req } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { AccountLimit } from '../../common/security/account-limit.guard';
import { AllowRight } from '../auth/decorators/allow-right.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { readUploadedFile } from './read-upload';
import { UploadsService } from './uploads.service';
import { UploadedImageDto } from './dto/uploaded-image.dto';

@ApiTags('uploads')
@ApiBearerAuth()
@Roles(UserRole.ADMIN, UserRole.EDITOR)
@AllowRight('isAuthor')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('image')
  @AccountLimit('upload', 20)
  @ApiOperation({ summary: 'Upload cover image (ADMIN, EDITOR or blog author)' })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: { type: 'string', format: 'binary' },
      },
    },
  })
  async uploadImage(@Req() req: FastifyRequest): Promise<UploadedImageDto> {
    return this.uploadsService.saveImage(await readUploadedFile(req));
  }
}
