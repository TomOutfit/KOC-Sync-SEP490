import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, IsString, Max, Min } from 'class-validator';

export class CreateAvatarUploadDto {
  @ApiProperty({
    enum: ['image/jpeg', 'image/png', 'image/webp'],
    example: 'image/png',
    description: 'MIME type of the avatar image to upload',
  })
  @IsString()
  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  contentType!: string;

  @ApiProperty({
    example: 102400,
    minimum: 1,
    maximum: 5 * 1024 * 1024,
    description: 'Exact byte size of the image (max 5 MB)',
  })
  @IsInt()
  @Min(1)
  @Max(5 * 1024 * 1024)
  contentLength!: number;
}
