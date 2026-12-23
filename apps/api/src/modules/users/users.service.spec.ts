import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { UserRole } from '@prisma/client';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let service: UsersService;
  let prisma: {
    user: { findUnique: jest.Mock; update: jest.Mock };
    kocProfile: { update: jest.Mock };
    $transaction: jest.Mock;
  };
  let auditLog: { record: jest.Mock };
  let storage: {
    createAvatarUpload: jest.Mock;
    getAvatarUrl: jest.Mock;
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
      getAvatarUrl: jest.fn((userId: string, key: string) => `https://cdn.test/${key}`),
    };
    service = new UsersService(
      prisma as unknown as PrismaService,
      auditLog as unknown as AuditLogService,
      storage as unknown as StorageService,
    );
  });

  it('returns only safe profile fields and the current KOC bank configuration', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      fullName: 'Phu Nguyen',
      email: 'phu@example.com',
      role: UserRole.KOC,
      avatarUrl: null,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      isActive: true,
      kocProfile: { bankBin: '970436', bankAccount: '0123456789' },
    });

    const result = await service.getMyProfile('user-1');

    expect(result).toMatchObject({
      id: 'user-1',
      fullName: 'Phu Nguyen',
      bank: { bankBin: '970436', bankAccount: '0123456789' },
    });
    expect(result).not.toHaveProperty('passwordHash');
  });

  it('updates personal and bank details in one transaction and records changed field names', async () => {
    prisma.user.findUnique
      .mockResolvedValueOnce({
        id: 'user-1',
        isActive: true,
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

    await service.updateMyProfile('user-1', UserRole.KOC, {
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

  it('rejects empty updates and bank changes for non-KOC users', async () => {
    await expect(
      service.updateMyProfile('user-1', UserRole.KOC, {}),
    ).rejects.toThrow(BadRequestException);
    await expect(
      service.updateMyProfile('user-1', UserRole.BRAND_MANAGER, { bankBin: '970436' }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.user.findUnique).not.toHaveBeenCalled();
  });

  it('rejects a storage key that does not belong to the current user', async () => {
    prisma.user.findUnique.mockResolvedValueOnce({
      id: 'user-1',
      isActive: true,
      kocProfile: null,
    });
    storage.getAvatarUrl.mockImplementation(() => {
      throw new BadRequestException('Avatar storage key does not belong to the authenticated user');
    });

    await expect(
      service.updateMyProfile('user-1', UserRole.BRAND_MANAGER, {
        storageKey: 'avatars/other-user/avatar.png',
      }),
    ).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects profile access for deactivated accounts', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-1',
      isActive: false,
    });

    await expect(service.getMyProfile('user-1')).rejects.toThrow(ForbiddenException);
  });
});
