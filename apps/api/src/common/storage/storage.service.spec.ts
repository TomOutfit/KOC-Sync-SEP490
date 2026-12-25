import { ConfigService } from '@nestjs/config';
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { detectImageExtension, StorageService } from './storage.service';

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}));

const PNG_HEADER = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d];
const JPEG_HEADER = [0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1];
const WEBP_HEADER = [0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const HTML_HEADER = Array.from(Buffer.from('<html><body>'));

describe('StorageService', () => {
  let service: StorageService;
  let send: jest.SpyInstance;
  const configValues: Record<string, string> = {
    S3_ENDPOINT: 'http://localhost:9000',
    S3_ACCESS_KEY: 'test-access-key',
    S3_SECRET_KEY: 'test-secret-key',
    S3_BUCKET: 'kocsync-media',
  };
  const key = 'avatars/user-123/123e4567-e89b-12d3-a456-426614174000.png';

  const mockStoredObject = (header: number[], contentLength = 1024) => {
    send.mockImplementation(async (command: unknown) => {
      if (command instanceof HeadObjectCommand) return { ContentLength: contentLength };
      if (command instanceof GetObjectCommand) {
        return { Body: { transformToByteArray: async () => Uint8Array.from(header) } };
      }
      if (command instanceof DeleteObjectCommand) return {};
      throw new Error('Unexpected command');
    });
  };
  const sentCommands = () => send.mock.calls.map(([command]) => command.constructor);

  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(getSignedUrl).mockResolvedValue('https://minio.test/upload');
    const configService = {
      get: jest.fn((name: string) => configValues[name]),
    } as unknown as ConfigService;
    service = new StorageService(configService);
    send = jest.spyOn(S3Client.prototype, 'send');
  });

  afterEach(() => send.mockRestore());

  it('creates a short-lived, content-constrained avatar upload URL', async () => {
    const result = await service.createAvatarUpload('user-123', 'image/png', 1024);

    expect(result.uploadUrl).toBe('https://minio.test/upload');
    expect(result.storageKey).toMatch(/^avatars\/user-123\/[0-9a-f-]{36}\.png$/);
    expect(result.avatarUrl).toBe(`http://localhost:9000/kocsync-media/${result.storageKey}`);
    expect(result.expiresIn).toBe(600);

    const [client, command, options] = jest.mocked(getSignedUrl).mock.calls[0];
    expect(client).toBeDefined();
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'kocsync-media',
      ContentLength: 1024,
      ContentType: 'image/png',
    });
    expect(options).toEqual({
      expiresIn: 600,
      signableHeaders: new Set(['content-type']),
    });
  });

  it('rejects unsupported image types and files larger than 5 MB', async () => {
    await expect(service.createAvatarUpload('user-123', 'image/svg+xml', 10)).rejects.toThrow(
      'Avatar must be a JPEG, PNG, or WebP image',
    );
    await expect(
      service.createAvatarUpload('user-123', 'image/png', 5 * 1024 * 1024 + 1),
    ).rejects.toThrow('Avatar must be between 1 byte and 5 MB');
  });

  it('detects real image types from file signatures', () => {
    expect(detectImageExtension(Uint8Array.from(PNG_HEADER))).toBe('png');
    expect(detectImageExtension(Uint8Array.from(JPEG_HEADER))).toBe('jpg');
    expect(detectImageExtension(Uint8Array.from(WEBP_HEADER))).toBe('webp');
    expect(detectImageExtension(Uint8Array.from(HTML_HEADER))).toBeNull();
    expect(detectImageExtension(new Uint8Array())).toBeNull();
  });

  describe('resolveUploadedAvatarUrl', () => {
    it('returns the public URL when the uploaded object exists and is a real image', async () => {
      mockStoredObject(PNG_HEADER);

      await expect(service.resolveUploadedAvatarUrl('user-123', key)).resolves.toBe(
        `http://localhost:9000/kocsync-media/${key}`,
      );
      expect(sentCommands()).toEqual([HeadObjectCommand, GetObjectCommand]);
      expect(send.mock.calls[1][0].input).toMatchObject({ Key: key, Range: 'bytes=0-11' });
    });

    it('rejects keys belonging to another user without touching storage', async () => {
      await expect(service.resolveUploadedAvatarUrl('another-user', key)).rejects.toThrow(
        'Avatar storage key does not belong to the authenticated user',
      );
      expect(send).not.toHaveBeenCalled();
    });

    it('rejects a valid key whose object was never uploaded', async () => {
      send.mockRejectedValue(
        Object.assign(new Error('NotFound'), { name: 'NotFound', $metadata: { httpStatusCode: 404 } }),
      );

      await expect(service.resolveUploadedAvatarUrl('user-123', key)).rejects.toThrow(
        'Avatar has not been uploaded yet or the upload has failed',
      );
    });

    it('rejects and deletes a file whose bytes are not an image', async () => {
      mockStoredObject(HTML_HEADER);

      await expect(service.resolveUploadedAvatarUrl('user-123', key)).rejects.toThrow(
        'Uploaded file is not a valid JPEG, PNG, or WebP image',
      );
      expect(sentCommands()).toContain(DeleteObjectCommand);
    });

    it('rejects and deletes an image whose real type differs from the key extension', async () => {
      mockStoredObject(JPEG_HEADER);

      await expect(service.resolveUploadedAvatarUrl('user-123', key)).rejects.toThrow(
        'Uploaded file is not a valid JPEG, PNG, or WebP image',
      );
      expect(sentCommands()).toContain(DeleteObjectCommand);
    });

    it('rejects and deletes an object larger than 5 MB', async () => {
      mockStoredObject(PNG_HEADER, 5 * 1024 * 1024 + 1);

      await expect(service.resolveUploadedAvatarUrl('user-123', key)).rejects.toThrow(
        'Avatar must be between 1 byte and 5 MB',
      );
      expect(sentCommands()).toEqual([HeadObjectCommand, DeleteObjectCommand]);
    });

    it('reports storage outages as 503 instead of a validation error', async () => {
      send.mockRejectedValue(new Error('connect ECONNREFUSED'));

      await expect(service.resolveUploadedAvatarUrl('user-123', key)).rejects.toThrow(
        'Object storage is temporarily unavailable',
      );
    });
  });

  describe('deleteAvatarByUrlQuietly', () => {
    it('deletes an older owned avatar URL and ignores the current key or external URLs', async () => {
      send.mockResolvedValue({});
      const oldKey = 'avatars/user-123/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png';
      const oldUrl = `http://localhost:9000/kocsync-media/${oldKey}`;

      await service.deleteAvatarByUrlQuietly('user-123', oldUrl, key);
      expect(sentCommands()).toEqual([DeleteObjectCommand]);
      expect(send.mock.calls[0][0].input).toEqual({ Bucket: 'kocsync-media', Key: oldKey });

      send.mockClear();
      await service.deleteAvatarByUrlQuietly('user-123', `http://localhost:9000/kocsync-media/${key}`, key);
      await service.deleteAvatarByUrlQuietly('user-123', 'https://external.example.com/avatar.png', key);
      await service.deleteAvatarByUrlQuietly(
        'user-123',
        'http://localhost:9000/kocsync-media/avatars/other-user/aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa.png',
        key,
      );
      expect(send).not.toHaveBeenCalled();
    });
  });
});
