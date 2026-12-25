import { AuthUserDto } from './auth';

export type AvatarMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface KocProfileDto {
  handleTiktok: string | null;
  followersCount: number;
  engagementRate: number;
  niche: string | null;
  bankBin: string | null;
  bankAccount: string | null;
}

export interface UserProfileDto extends AuthUserDto {
  kocProfile: KocProfileDto | null;
}

export interface UpdateMyProfileRequestDto {
  fullName?: string;
  bankBin?: string | null;
  bankAccount?: string | null;
  storageKey?: string;
}

export interface CreateAvatarUploadRequestDto {
  contentType: AvatarMimeType;
  contentLength: number;
}

export interface CreateAvatarUploadResponseDto {
  uploadUrl: string;
  storageKey: string;
  avatarUrl: string;
  expiresIn: number;
}
