import { ValidationPipe } from '@nestjs/common';
import { CreateAvatarUploadDto } from './dto/create-avatar-upload.dto';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';

describe('Users DTO Validation (FUNC-USR-01)', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });

  // [Normal]
  it('accepts valid CreateAvatarUploadDto payloads', async () => {
    const result = await pipe.transform(
      { contentType: 'image/webp', contentLength: 2048 },
      { type: 'body', metatype: CreateAvatarUploadDto },
    );
    expect(result).toEqual({ contentType: 'image/webp', contentLength: 2048 });
  });

  // [Boundary & Abnormal]
  it('rejects unsupported contentType and out-of-range contentLength', async () => {
    await expect(
      pipe.transform(
        { contentType: 'image/gif', contentLength: 1024 },
        { type: 'body', metatype: CreateAvatarUploadDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { contentType: 'image/png', contentLength: 0 },
        { type: 'body', metatype: CreateAvatarUploadDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { contentType: 'image/png', contentLength: 5 * 1024 * 1024 + 1 },
        { type: 'body', metatype: CreateAvatarUploadDto },
      ),
    ).rejects.toThrow();
  });

  // [Normal]
  it('trims fullName and accepts valid bank and storageKey fields', async () => {
    const result = await pipe.transform(
      {
        fullName: '  Nguyen Van A  ',
        bankBin: '970436',
        bankAccount: '0123456789',
        storageKey: 'avatars/user-1/123e4567-e89b-12d3-a456-426614174000.png',
      },
      { type: 'body', metatype: UpdateMyProfileDto },
    );

    expect(result.fullName).toBe('Nguyen Van A');
  });

  // [Abnormal]
  it('rejects non-whitelisted fields, empty storageKey, and invalid bank formats', async () => {
    await expect(
      pipe.transform(
        { fullName: 'Valid Name', role: 'ADMIN' },
        { type: 'body', metatype: UpdateMyProfileDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { storageKey: '' },
        { type: 'body', metatype: UpdateMyProfileDto },
      ),
    ).rejects.toThrow();

    await expect(
      pipe.transform(
        { bankBin: 'ABC123' },
        { type: 'body', metatype: UpdateMyProfileDto },
      ),
    ).rejects.toThrow();
  });
});
