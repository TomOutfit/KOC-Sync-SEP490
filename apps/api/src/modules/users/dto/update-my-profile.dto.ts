import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsNotEmpty, IsString, Length, Matches, ValidateIf } from 'class-validator';

export class UpdateMyProfileDto {
  @ApiPropertyOptional({
    example: 'Nguyen Van A',
    minLength: 2,
    maxLength: 120,
    description: 'Display name of the authenticated user',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @Length(2, 120)
  fullName?: string;

  @ApiPropertyOptional({
    example: '970436',
    nullable: true,
    description: 'NAPAS bank BIN (6-20 digits, KOC only; pass null to clear)',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @Matches(/^\d{6,20}$/)
  bankBin?: string | null;

  @ApiPropertyOptional({
    example: '0123456789',
    nullable: true,
    description: 'Bank account number (5-40 digits, KOC only; pass null to clear)',
  })
  @ValidateIf((_object, value) => value !== undefined && value !== null)
  @IsString()
  @Matches(/^\d{5,40}$/)
  bankAccount?: string | null;

  @ApiPropertyOptional({
    example: 'avatars/550e8400-e29b-41d4-a716-446655440000/123e4567-e89b-12d3-a456-426614174000.png',
    description: 'Object storage key returned by POST /users/me/avatar/presign',
  })
  @ValidateIf((_object, value) => value !== undefined)
  @IsString()
  @IsNotEmpty()
  storageKey?: string;
}
