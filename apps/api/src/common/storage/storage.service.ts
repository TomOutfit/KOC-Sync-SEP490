import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

const AVATAR_CONTENT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_UPLOAD_TTL_SECONDS = 600;

@Injectable()
export class StorageService {
  private readonly client: S3Client;
  private readonly bucket: string;
  private readonly publicBaseUrl: string;

  constructor(configService: ConfigService) {
    const endpoint = configService.get<string>('S3_ENDPOINT');
    const accessKey = configService.get<string>('S3_ACCESS_KEY');
    const secretKey = configService.get<string>('S3_SECRET_KEY');
    this.bucket = configService.get<string>('S3_BUCKET') ?? '';
    this.publicBaseUrl = configService.get<string>('S3_PUBLIC_BASE_URL') ?? endpoint ?? '';

    if (!endpoint || !accessKey || !secretKey || !this.bucket || !this.publicBaseUrl) {
      throw new Error(
        'S3_ENDPOINT, S3_ACCESS_KEY, S3_SECRET_KEY, and S3_BUCKET must be configured',
      );
    }

    this.client = new S3Client({
      endpoint,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: accessKey, secretAccessKey: secretKey },
    });
  }

  async createAvatarUpload(userId: string, contentType: string, contentLength: number) {
    const extension = AVATAR_CONTENT_TYPES[contentType as keyof typeof AVATAR_CONTENT_TYPES];
    if (!extension) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar must be a JPEG, PNG, or WebP image',
      });
    }
    if (!Number.isInteger(contentLength) || contentLength < 1 || contentLength > AVATAR_MAX_BYTES) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar must be between 1 byte and 5 MB',
      });
    }

    const storageKey = `avatars/${userId}/${randomUUID()}.${extension}`;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
      ContentType: contentType,
      ContentLength: contentLength,
    });
    const uploadUrl = await getSignedUrl(this.client, command, {
      expiresIn: AVATAR_UPLOAD_TTL_SECONDS,
    });

    return {
      uploadUrl,
      storageKey,
      avatarUrl: this.buildObjectUrl(storageKey),
      expiresIn: AVATAR_UPLOAD_TTL_SECONDS,
    };
  }

  getAvatarUrl(userId: string, storageKey: string): string {
    const [prefix, ownerId, filename, ...extraSegments] = storageKey.split('/');
    if (
      prefix !== 'avatars' ||
      ownerId !== userId ||
      extraSegments.length > 0 ||
      !/^[0-9a-f-]{36}\.(jpg|png|webp)$/.test(filename ?? '')
    ) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar storage key does not belong to the authenticated user',
      });
    }

    return this.buildObjectUrl(storageKey);
  }

  private buildObjectUrl(storageKey: string): string {
    const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
    return `${this.publicBaseUrl.replace(/\/+$/, '')}/${encodeURIComponent(this.bucket)}/${encodedKey}`;
  }
}
