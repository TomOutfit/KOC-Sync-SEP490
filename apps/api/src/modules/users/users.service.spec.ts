import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { UsersService } from './users.service';

describe('UsersService (FUNC-USR-01)', () => {
  let service: UsersService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock };
    kocProfile: { update: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditLog: { record: jest.Mock };
  let storage: {
    createAvatarUpload: jest.Mock;
    resolveUploadedAvatarUrl: jest.Mock;
    deleteAvatarByUrlQuietly: jest.Mock;
  };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      kocProfile: { update: jest.fn() },
      $transaction: jest.fn((callback: (transaction: typeof prisma) => unknown) =>
        callback(prisma),
      ),
    };
    auditLog = { record: jest.fn().mockResolvedValue(undefined) };
    storage = {
      createAvatarUpload: jest.fn(),
      resolveUploadedAvatarUrl: jest.fn(async (_userId: string, key: string) => `https://cdn.test/${key}`),
      deleteAvatarByUrlQuietly: jest.fn().mockResolvedValue(undefined),
    };
    service = new UsersService(
      prisma as unknown as PrismaService,
      auditLog as unknown as AuditLogService,
      storage as unknown as StorageService,
    );
  });

  // [Normal]
  it('returns only safe profile fields and the current KOC bank configuration', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      fullName: 'Phu Nguyen',
      email: 'phu@example.com',
      role: UserRole.KOC,
      avatarUrl: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isActive: true,
      kocProfile: {
        handleTiktok: '@phu',
        followersCount: 1200,
        engagementRate: { toString: () => '4.25' },
        niche: 'Beauty',
        bankBin: '970436',
        bankAccount: '0123456789',
      },
    });

    const result = await service.getMyProfile('user-1');

    expect(result).toMatchObject({
      id: 'user-1',
      fullName: 'Phu Nguyen',
      isActive: true,
      kocProfile: {
        handleTiktok: '@phu',
        followersCount: 1200,
        engagementRate: 4.25,
        niche: 'Beauty',
        bankBin: '970436',
        bankAccount: '0123456789',
      },
    });
    expect(result).not.toHaveProperty('passwordHash');
  });

  // [Abnormal]
  it('throws NotFoundException when getting profile of a non-existent user', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    await expect(service.getMyProfile('missing-user')).rejects.toThrow(NotFoundException);
  });

  // [Abnormal]
  it('rejects profile access for deactivated accounts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      isActive: false,
    });

    await expect(service.getMyProfile('user-1')).rejects.toThrow(ForbiddenException);
  });

  // [Normal]
  it('updates personal and bank details in one transaction and records changed field names', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'user-1',
        role: UserRole.KOC,
        isActive: true,
        avatarUrl: null,
        kocProfile: { userId: 'user-1' },
      })
      .mockResolvedValueOnce({
        id: 'user-1',
        fullName: 'Updated Name',
        email: 'phu@example.com',
        role: UserRole.KOC,
        avatarUrl: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        isActive: true,
        kocProfile: { bankBin: '970436', bankAccount: '0123456789' },
      });

    await service.updateMyProfile('user-1', {
      fullName: 'Updated Name',
      bankBin: '970436',
      bankAccount: '0123456789',
    });

    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { fullName: 'Updated Name' },
    });
    expect(prisma.kocProfile.update).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: { bankBin: '970436', bankAccount: '0123456789' },
    });
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-1',
        action: 'USER_PROFILE_UPDATED',
        metadata: { changedFields: ['fullName', 'bankBin', 'bankAccount'] },
      }),
    );
  });

  // [Boundary]
  it('allows a KOC to clear bank configuration using null values', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'user-1',
        role: UserRole.KOC,
        isActive: true,
        avatarUrl: null,
        kocProfile: { userId: 'user-1' },
      })
      .mockResolvedValueOnce({
        id: 'user-1',
        fullName: 'Phu Nguyen',
        email: 'phu@example.com',
        role: UserRole.KOC,
        avatarUrl: null,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        isActive: true,
        kocProfile: { bankBin: null, bankAccount: null },
      });

    const result = await service.updateMyProfile('user-1', {
      bankBin: null,
      bankAccount: null,
    });

    expect(prisma.kocProfile.update).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      data: { bankBin: null, bankAccount: null },
    });
    expect(result.kocProfile).toMatchObject({ bankBin: null, bankAccount: null });
  });

  // [Abnormal]
  it('rejects empty updates and whitespace-only fullName before querying DB', async () => {
    await expect(service.updateMyProfile('user-1', {})).rejects.toThrow(BadRequestException);
    await expect(service.updateMyProfile('user-1', { fullName: ' a ' })).rejects.toThrow(
      BadRequestException,
    );
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  // [Abnormal]
  it('rejects bank changes when DB role is not KOC (anti-stale-JWT check)', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'user-1',
      role: UserRole.BRAND_MANAGER,
      isActive: true,
      avatarUrl: null,
      kocProfile: null,
    });

    await expect(
      service.updateMyProfile('user-1', { bankBin: '970436' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // [Abnormal]
  it('rejects profile updates for deactivated or missing accounts', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.updateMyProfile('missing-user', { fullName: 'Valid Name' }),
    ).rejects.toThrow(NotFoundException);

    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'user-1',
      role: UserRole.KOC,
      isActive: false,
      avatarUrl: null,
      kocProfile: { userId: 'user-1' },
    });
    await expect(
      service.updateMyProfile('user-1', { fullName: 'Valid Name' }),
    ).rejects.toThrow(ForbiddenException);
  });

  // [Abnormal]
  it('rejects a storage key that does not belong to the current user', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'user-1',
      role: UserRole.BRAND_MANAGER,
      isActive: true,
      avatarUrl: null,
      kocProfile: null,
    });
    storage.resolveUploadedAvatarUrl.mockRejectedValue(
      new BadRequestException('Avatar storage key does not belong to the authenticated user'),
    );

    await expect(
      service.updateMyProfile('user-1', {
        storageKey: 'avatars/other-user/avatar.png',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  // [Abnormal]
  it('does not save an avatar whose object has not been uploaded', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'user-1',
      role: UserRole.BRAND_MANAGER,
      isActive: true,
      avatarUrl: null,
      kocProfile: null,
    });
    storage.resolveUploadedAvatarUrl.mockRejectedValue(
      new BadRequestException('Avatar has not been uploaded yet or the upload has failed'),
    );

    await expect(
      service.updateMyProfile('user-1', {
        storageKey: 'avatars/user-1/123e4567-e89b-12d3-a456-426614174000.png',
      }),
    ).rejects.toThrow('Avatar has not been uploaded yet');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  // [Normal]
  it('saves the verified avatar URL and cleans up the previous avatar', async () => {
    const oldAvatarUrl = 'https://cdn.test/avatars/user-1/old-key.png';
    const key = 'avatars/user-1/123e4567-e89b-12d3-a456-426614174000.png';
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'user-1',
        role: UserRole.BRAND_MANAGER,
        isActive: true,
        avatarUrl: oldAvatarUrl,
        kocProfile: null,
      })
      .mockResolvedValueOnce({
        id: 'user-1',
        fullName: 'Phu Nguyen',
        email: 'phu@example.com',
        role: UserRole.BRAND_MANAGER,
        avatarUrl: `https://cdn.test/${key}`,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        isActive: true,
        kocProfile: null,
      });

    const result = await service.updateMyProfile('user-1', {
      storageKey: key,
    });

    expect(storage.resolveUploadedAvatarUrl).toHaveBeenCalledWith('user-1', key);
    expect(prisma.user.update).toHaveBeenCalledWith({
      where: { id: 'user-1' },
      data: { avatarUrl: `https://cdn.test/${key}` },
    });
    expect(storage.deleteAvatarByUrlQuietly).toHaveBeenCalledWith('user-1', oldAvatarUrl, key);
    expect(result).toMatchObject({ avatarUrl: `https://cdn.test/${key}`, kocProfile: null });
  });

  // [Normal]
  it('presigns an avatar upload for an active user and records audit log', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({ isActive: true });
    storage.createAvatarUpload.mockResolvedValue({
      uploadUrl: 'https://minio.test/upload',
      storageKey: 'avatars/user-1/123e4567-e89b-12d3-a456-426614174000.png',
      avatarUrl: 'https://cdn.test/avatars/user-1/123e4567-e89b-12d3-a456-426614174000.png',
      expiresIn: 600,
    });

    const result = await service.createAvatarUpload('user-1', {
      contentType: 'image/png',
      contentLength: 1024,
    });

    expect(result.expiresIn).toBe(600);
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-1',
        action: 'USER_AVATAR_UPLOAD_PRESIGNED',
      }),
    );
  });

  // [Abnormal]
  it('rejects avatar presign for deactivated or missing users', async () => {
    prisma.user.findUnique.mockResolvedValueOnce(null);
    await expect(
      service.createAvatarUpload('missing-user', {
        contentType: 'image/png',
        contentLength: 1024,
      }),
    ).rejects.toThrow(NotFoundException);

    prisma.user.findUnique.mockResolvedValueOnce({ isActive: false });
    await expect(
      service.createAvatarUpload('user-1', {
        contentType: 'image/png',
        contentLength: 1024,
      }),
    ).rejects.toThrow(ForbiddenException);
  });
});
