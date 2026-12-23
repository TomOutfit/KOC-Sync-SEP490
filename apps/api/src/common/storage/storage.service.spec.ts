import { ConfigService } from '@nestjs/config';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { StorageService } from './storage.service';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}));

describe('StorageService', () => {
  let service: StorageService;
  const configValues: Record<string, string> = {
    S3_ENDPOINT: 'http://localhost:9000',
    S3_ACCESS_KEY: 'test-access-key',
    S3_SECRET_KEY: 'test-secret-key',
    S3_BUCKET: 'kocsync-media',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getSignedUrl).mockResolvedValue('https://minio.test/upload');
    const configService = {
      get: jest.fn((key: string) => configValues[key]),
    } as unknown as ConfigService;
    service = new StorageService(configService);
  });

  it('creates a short-lived, content-constrained avatar upload URL', async () => {
    const result = await service.createAvatarUpload(
      'user-123',
      'image/png',
      1024,
    );

    expect(result.uploadUrl).toBe('https://minio.test/upload');
    expect(result.storageKey).toMatch(/^avatars\/user-123\/[0-9a-f-]{36}\.png$/);
    expect(result.avatarUrl).toBe(
      `http://localhost:9000/kocsync-media/${result.storageKey}`,
    );
    expect(result.expiresIn).toBe(600);

    const [client, command, options] = jest.mocked(getSignedUrl).mock.calls[0];
    expect(client).toBeDefined();
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'kocsync-media',
      ContentLength: 1024,
      ContentType: 'image/png',
    });
    expect(options).toEqual({ expiresIn: 600 });
  });

  it('rejects unsupported image types and files larger than 5 MB', async () => {
    await expect(service.createAvatarUpload('user-123', 'image/svg+xml', 10)).rejects.toThrow(
      'Avatar must be a JPEG, PNG, or WebP image',
    );
    await expect(
      service.createAvatarUpload('user-123', 'image/png', 5 * 1024 * 1024 + 1),
    ).rejects.toThrow('Avatar must be between 1 byte and 5 MB');
  });

  it('only resolves avatar keys belonging to their user', () => {
    const key = 'avatars/user-123/123e4567-e89b-12d3-a456-426614174000.webp';

    expect(service.getAvatarUrl('user-123', key)).toBe(
      `http://localhost:9000/kocsync-media/${key}`,
    );
    expect(() => service.getAvatarUrl('another-user', key)).toThrow(
      'Avatar storage key does not belong to the authenticated user',
    );
  });
});
