import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  HeadObjectCommandOutput,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

const AVATAR_CONTENT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
} as const;

type AvatarContentType = keyof typeof AVATAR_CONTENT_TYPES;
type AvatarExtension = (typeof AVATAR_CONTENT_TYPES)[AvatarContentType];

const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
const AVATAR_UPLOAD_TTL_SECONDS = 600;
/** Enough bytes to recognise JPEG (3), PNG (8) and WebP (12) signatures. */
const SIGNATURE_BYTES = 12;

/**
 * Detects the real image type from the first bytes of a file ("magic numbers").
 * The Content-Type sent by the client is only a claim; the signature is what the
 * bytes actually are, so a renamed .exe/.html/.svg is rejected here.
 */
export function detectImageExtension(header: Uint8Array): AvatarExtension | null {
  const startsWith = (signature: number[], offset = 0) =>
    header.length >= offset + signature.length &&
    signature.every((byte, index) => header[offset + index] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  // WebP = "RIFF" <4-byte size> "WEBP"
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return 'webp';
  }
  return null;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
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
    const extension = AVATAR_CONTENT_TYPES[contentType as AvatarContentType];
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
      signableHeaders: new Set(['content-type']),
    });

    return {
      uploadUrl,
      storageKey,
      avatarUrl: this.buildObjectUrl(storageKey),
      expiresIn: AVATAR_UPLOAD_TTL_SECONDS,
    };
  }

  /**
   * Confirms an avatar upload before it is persisted on the profile:
   * 1. the key was generated for this user (ownership),
   * 2. the object really exists in the bucket (no broken avatar links),
   * 3. its stored size is within limits,
   * 4. its first bytes are a real JPEG/PNG/WebP matching the key extension.
   * Objects failing step 3 or 4 are deleted so they cannot be served publicly.
   */
  async resolveUploadedAvatarUrl(userId: string, storageKey: string): Promise<string> {
    const expectedExtension = this.assertAvatarKeyOwnership(userId, storageKey);

    const head = await this.headObject(storageKey);
    if (!head) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar has not been uploaded yet or the upload has failed',
      });
    }

    const size = head.ContentLength ?? 0;
    if (size < 1 || size > AVATAR_MAX_BYTES) {
      await this.deleteObjectQuietly(storageKey);
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar must be between 1 byte and 5 MB',
      });
    }

    const header = await this.readObjectHeader(storageKey);
    if (detectImageExtension(header) !== expectedExtension) {
      await this.deleteObjectQuietly(storageKey);
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Uploaded file is not a valid JPEG, PNG, or WebP image',
      });
    }

    return this.buildObjectUrl(storageKey);
  }

  /**
   * Best-effort cleanup of a user's previous avatar after a new avatar is saved.
   * Ignores external URLs, malformed keys, or keys belonging to other users.
   */
  async deleteAvatarByUrlQuietly(
    userId: string,
    avatarUrl: string | null | undefined,
    keepStorageKey?: string,
  ): Promise<void> {
    if (!avatarUrl) {
      return;
    }
    const basePrefix = `${this.publicBaseUrl.replace(/\/+$/, '')}/${encodeURIComponent(this.bucket)}/`;
    if (!avatarUrl.startsWith(basePrefix)) {
      return;
    }

    let storageKey: string;
    try {
      storageKey = avatarUrl
        .slice(basePrefix.length)
        .split('/')
        .map((segment) => decodeURIComponent(segment))
        .join('/');
    } catch {
      return;
    }

    if (storageKey === keepStorageKey || !this.parseOwnedAvatarExtension(userId, storageKey)) {
      return;
    }

    await this.deleteObjectQuietly(storageKey);
  }

  private assertAvatarKeyOwnership(userId: string, storageKey: string): AvatarExtension {
    const extension = this.parseOwnedAvatarExtension(userId, storageKey);
    if (!extension) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Avatar storage key does not belong to the authenticated user',
      });
    }
    return extension;
  }

  private parseOwnedAvatarExtension(userId: string, storageKey: string): AvatarExtension | null {
    const [prefix, ownerId, filename, ...extraSegments] = storageKey.split('/');
    const match =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/.exec(
        filename ?? '',
      );
    if (prefix !== 'avatars' || ownerId !== userId || extraSegments.length > 0 || !match) {
      return null;
    }
    return match[1] as AvatarExtension;
  }

  private async headObject(storageKey: string): Promise<HeadObjectCommandOutput | null> {
    try {
      return await this.client.send(
        new HeadObjectCommand({ Bucket: this.bucket, Key: storageKey }),
      );
    } catch (error) {
      if (this.isNotFound(error)) {
        return null;
      }
      throw this.storageUnavailable(error);
    }
  }

  private async readObjectHeader(storageKey: string): Promise<Uint8Array> {
    try {
      const object = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: storageKey,
          Range: `bytes=0-${SIGNATURE_BYTES - 1}`,
        }),
      );
      return (await object.Body?.transformToByteArray()) ?? new Uint8Array();
    } catch (error) {
      throw this.storageUnavailable(error);
    }
  }

  private async deleteObjectQuietly(storageKey: string): Promise<void> {
    try {
      await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: storageKey }));
    } catch (error) {
      this.logger.warn(`Failed to delete rejected avatar ${storageKey}: ${String(error)}`);
    }
  }

  private isNotFound(error: unknown): boolean {
    const candidate = error as { name?: string; $metadata?: { httpStatusCode?: number } };
    return (
      candidate?.name === 'NotFound' ||
      candidate?.name === 'NoSuchKey' ||
      candidate?.$metadata?.httpStatusCode === 404
    );
  }

  private storageUnavailable(error: unknown): ServiceUnavailableException {
    this.logger.error(`Object storage request failed: ${String(error)}`);
    return new ServiceUnavailableException({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'Object storage is temporarily unavailable',
    });
  }

  private buildObjectUrl(storageKey: string): string {
    const encodedKey = storageKey.split('/').map(encodeURIComponent).join('/');
    return `${this.publicBaseUrl.replace(/\/+$/, '')}/${encodeURIComponent(this.bucket)}/${encodedKey}`;
  }
}
