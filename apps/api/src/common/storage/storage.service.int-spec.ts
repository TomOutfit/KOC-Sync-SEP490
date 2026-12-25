/**
 * End-to-end check of the avatar presigned-upload flow against a REAL MinIO server:
 * presign -> client PUT -> confirm (HEAD + signature check) -> anonymous public GET.
 *
 * Run:  docker compose -f infra/docker-compose.yml up -d minio
 *       cd apps/api && npm run test:integration
 *
 * Uses its own bucket (S3_TEST_BUCKET, default `kocsync-it`) so it never touches dev data.
 */
import { ConfigService } from '@nestjs/config';
import {
  CreateBucketCommand,
  HeadObjectCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { randomUUID } from 'crypto';
import { StorageService } from './storage.service';

const config: Record<string, string> = {
  S3_ENDPOINT: process.env.S3_ENDPOINT ?? 'http://localhost:9000',
  S3_ACCESS_KEY: process.env.S3_ACCESS_KEY ?? 'minioadmin',
  S3_SECRET_KEY: process.env.S3_SECRET_KEY ?? 'minioadmin',
  S3_BUCKET: process.env.S3_TEST_BUCKET ?? 'kocsync-it',
};

// Smallest valid PNG (1x1 transparent pixel).
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('StorageService avatar upload (MinIO integration)', () => {
  const userId = `it-${randomUUID()}`;
  let service: StorageService;
  let admin: S3Client;

  beforeAll(async () => {
    admin = new S3Client({
      endpoint: config.S3_ENDPOINT,
      region: 'us-east-1',
      forcePathStyle: true,
      credentials: { accessKeyId: config.S3_ACCESS_KEY, secretAccessKey: config.S3_SECRET_KEY },
    });
    try {
      await admin.send(new CreateBucketCommand({ Bucket: config.S3_BUCKET }));
    } catch (error) {
      const name = (error as { name?: string }).name;
      if (name !== 'BucketAlreadyOwnedByYou' && name !== 'BucketAlreadyExists') throw error;
    }
    // Same policy as infra/docker-compose.yml: only avatars/* is publicly readable.
    await admin.send(
      new PutBucketPolicyCommand({
        Bucket: config.S3_BUCKET,
        Policy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Allow',
              Principal: { AWS: ['*'] },
              Action: ['s3:GetObject'],
              Resource: [`arn:aws:s3:::${config.S3_BUCKET}/avatars/*`],
            },
          ],
        }),
      }),
    );

    service = new StorageService({
      get: (key: string) => config[key],
    } as unknown as ConfigService);
  });

  afterAll(() => admin?.destroy());

  const presignAndPut = async (bytes: Buffer, contentType = 'image/png') => {
    const upload = await service.createAvatarUpload(userId, 'image/png', bytes.length);
    const response = await fetch(upload.uploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: new Uint8Array(bytes),
    });
    return { upload, response };
  };

  it('uploads a real PNG via the presigned URL, confirms it, and serves it publicly', async () => {
    const { upload, response } = await presignAndPut(PNG_BYTES);
    expect(response.status).toBe(200);

    const avatarUrl = await service.resolveUploadedAvatarUrl(userId, upload.storageKey);
    expect(avatarUrl).toBe(upload.avatarUrl);

    const publicGet = await fetch(avatarUrl);
    expect(publicGet.status).toBe(200);
    expect(Buffer.from(await publicGet.arrayBuffer()).equals(PNG_BYTES)).toBe(true);
  });

  it('refuses to confirm a key that was presigned but never uploaded', async () => {
    const upload = await service.createAvatarUpload(userId, 'image/png', PNG_BYTES.length);

    await expect(service.resolveUploadedAvatarUrl(userId, upload.storageKey)).rejects.toThrow(
      'Avatar has not been uploaded yet or the upload has failed',
    );
  });

  it('rejects the PUT when the client sends a different Content-Type than was signed', async () => {
    const { response } = await presignAndPut(PNG_BYTES, 'text/html');

    expect(response.status).toBe(403);
  });

  it('rejects and deletes a non-image file disguised as image/png', async () => {
    const fake = Buffer.from('<script>alert("not an image")</script>');
    const { upload, response } = await presignAndPut(fake);
    expect(response.status).toBe(200);

    await expect(service.resolveUploadedAvatarUrl(userId, upload.storageKey)).rejects.toThrow(
      'Uploaded file is not a valid JPEG, PNG, or WebP image',
    );
    await expect(
      admin.send(new HeadObjectCommand({ Bucket: config.S3_BUCKET, Key: upload.storageKey })),
    ).rejects.toMatchObject({ $metadata: { httpStatusCode: 404 } });
  });

  it('keeps objects outside avatars/ private to anonymous users', async () => {
    const privateKey = `videos/${randomUUID()}.mp4`;
    await admin.send(
      new PutObjectCommand({ Bucket: config.S3_BUCKET, Key: privateKey, Body: 'draft video' }),
    );

    const anonymousGet = await fetch(`${config.S3_ENDPOINT}/${config.S3_BUCKET}/${privateKey}`);
    expect(anonymousGet.status).toBe(403);
  });
});
