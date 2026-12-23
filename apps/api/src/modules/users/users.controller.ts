import { Body, Controller, Get, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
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
  getMyProfile(@CurrentUser() user: AuthenticatedUser) {
    return this.usersService.getMyProfile(user.id);
  }

  @Patch('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update the authenticated user profile and bank configuration' })
  updateMyProfile(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateMyProfileDto,
  ) {
    return this.usersService.updateMyProfile(user.id, user.role, dto);
  }

  @Post('me/avatar/presign')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Create a presigned MinIO URL for uploading a profile avatar' })
  createAvatarUpload(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateAvatarUploadDto,
  ) {
    return this.usersService.createAvatarUpload(user.id, dto);
  }
}
