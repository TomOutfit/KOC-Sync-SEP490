import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { AuthenticatedUser } from '../../common/auth/jwt-payload.interface';
import { CreateAvatarUploadDto } from './dto/create-avatar-upload.dto';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get('me')
  @ApiOperation({ summary: 'Get the authenticated user profile and bank configuration' })
  @ApiResponse({ status: 200, description: 'Canonical user profile returned' })
  @ApiResponse({ status: 401, description: 'Missing or invalid access token' })
  @ApiResponse({ status: 403, description: 'Account is deactivated (ACCOUNT_DISABLED)' })
  getMyProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMyProfile(user.id);
  }

  @Patch('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update the authenticated user profile and bank configuration' })
  @ApiResponse({ status: 200, description: 'Profile updated and returned' })
  @ApiResponse({ status: 400, description: 'Validation failed or uploaded avatar is invalid' })
  @ApiResponse({ status: 401, description: 'Missing or invalid access token' })
  @ApiResponse({ status: 403, description: 'Account is deactivated (ACCOUNT_DISABLED)' })
  @ApiResponse({ status: 503, description: 'Object storage temporarily unavailable' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMyProfileDto,
  ) {
    return this.usersService.updateMyProfile(user.id, dto);
  }

  @Post('me/avatar/presign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create a presigned MinIO URL for uploading a profile avatar' })
  @ApiResponse({ status: 200, description: 'Presigned upload URL and storageKey generated' })
  @ApiResponse({ status: 400, description: 'Unsupported image type or invalid contentLength' })
  @ApiResponse({ status: 401, description: 'Missing or invalid access token' })
  @ApiResponse({ status: 403, description: 'Account is deactivated (ACCOUNT_DISABLED)' })
  createAvatarUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAvatarUploadDto,
  ) {
    return this.usersService.createAvatarUpload(user.id, dto);
  }
}
