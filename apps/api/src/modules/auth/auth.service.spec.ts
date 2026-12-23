import { ConflictException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { UserRole } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { AuthService } from './auth.service';

describe('AuthService (FUNC-AUTH-01)', () => {
  let service: AuthService;
  let prisma: {
    user: { findUnique: jest.Mock; create: jest.Mock; update: jest.Mock };
    kocProfile: { create: jest.Mock };
    $transaction: jest.Mock;
  };
  let jwtService: JwtService;
  let configService: ConfigService;
  let auditLog: { record: jest.Mock };

  beforeEach(() => {
    prisma = {
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      kocProfile: {
        create: jest.fn(),
      },
      $transaction: jest.fn((cb: (tx: typeof prisma) => unknown) => cb(prisma)),
    };

    jwtService = new JwtService({});
    const testEnv: Record<string, string> = {
      JWT_SECRET: 'test-access-secret',
      JWT_REFRESH_SECRET: 'test-refresh-secret',
      JWT_ACCESS_EXPIRES_IN: '15m',
      JWT_REFRESH_EXPIRES_IN: '7d',
    };
    configService = {
      get: jest.fn((key: string, defaultValue?: string) => testEnv[key] ?? defaultValue),
    } as unknown as ConfigService;
    auditLog = { record: jest.fn().mockResolvedValue(undefined) };

    service = new AuthService(
      prisma as unknown as PrismaService,
      jwtService,
      configService,
      auditLog as unknown as AuditLogService,
    );
  });

  it('registers a KOC user, creates a KocProfile, records audit log, and returns JWT tokens', async () => {
    prisma.user.findUnique.mockResolvedValue(null);
    prisma.user.create.mockResolvedValue({
      id: 'user-1',
      fullName: 'Linh Chi',
      email: 'linhchi@kocsync.vn',
      passwordHash: 'hashed',
      role: UserRole.KOC,
      avatarUrl: null,
      isActive: true,
      createdAt: new Date(),
    });

    const result = await service.register({
      fullName: 'Linh Chi',
      email: 'LinhChi@kocsync.vn',
      password: 'Password@123',
      role: UserRole.KOC,
    });

    expect(result.accessToken).toBeDefined();
    expect(result.refreshToken).toBeDefined();
    expect(result.user.email).toBe('linhchi@kocsync.vn');
    expect(prisma.kocProfile.create).toHaveBeenCalledWith({
      data: { userId: 'user-1' },
    });
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-1',
        action: 'AUTH_REGISTER',
      }),
    );
  });

  it('throws ConflictException when registering a duplicate email', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'existing-1' });

    await expect(
      service.register({
        fullName: 'Duplicate',
        email: 'admin@kocsync.vn',
        password: 'Password@123',
      }),
    ).rejects.toThrow(ConflictException);
  });

  it('logs in an active user with valid credentials and records AUTH_LOGIN_SUCCESS', async () => {
    const passwordHash = await bcrypt.hash('Password@123', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-2',
      fullName: 'Brand Manager',
      email: 'brand@kocsync.vn',
      passwordHash,
      role: UserRole.BRAND_MANAGER,
      avatarUrl: null,
      isActive: true,
      createdAt: new Date(),
    });

    const result = await service.login({
      email: 'brand@kocsync.vn',
      password: 'Password@123',
    });

    expect(result.accessToken).toBeTruthy();
    expect(result.user.role).toBe(UserRole.BRAND_MANAGER);
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-2',
        action: 'AUTH_LOGIN_SUCCESS',
      }),
    );
  });

  it('rejects login for disabled account with ForbiddenException', async () => {
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-3',
      email: 'locked@kocsync.vn',
      passwordHash: 'hash',
      role: UserRole.KOC,
      isActive: false,
    });

    await expect(
      service.login({ email: 'locked@kocsync.vn', password: 'Password@123' }),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects login with wrong password and records AUTH_LOGIN_FAILED', async () => {
    const passwordHash = await bcrypt.hash('Password@123', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-4',
      email: 'staff@kocsync.vn',
      passwordHash,
      role: UserRole.CAMPAIGN_STAFF,
      isActive: true,
    });

    await expect(
      service.login({ email: 'staff@kocsync.vn', password: 'WrongPassword' }),
    ).rejects.toThrow(UnauthorizedException);

    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AUTH_LOGIN_FAILED',
      }),
    );
  });

  it('refreshes tokens when given a valid refresh token', async () => {
    const user = {
      id: 'user-5',
      fullName: 'Admin',
      email: 'admin@kocsync.vn',
      passwordHash: 'hash',
      role: UserRole.ADMIN,
      avatarUrl: null,
      isActive: true,
      createdAt: new Date(),
    };
    const refreshToken = await jwtService.signAsync(
      { sub: user.id, email: user.email, role: user.role, type: 'refresh' },
      { secret: 'test-refresh-secret', expiresIn: '7d' },
    );

    prisma.user.findUnique.mockResolvedValue(user);

    const result = await service.refresh({ refreshToken });
    expect(result.accessToken).toBeTruthy();
    expect(result.user.id).toBe('user-5');
  });

  it('changes password when current password matches and records AUTH_PASSWORD_CHANGED', async () => {
    const passwordHash = await bcrypt.hash('OldPass@123', 10);
    prisma.user.findUnique.mockResolvedValue({
      id: 'user-6',
      passwordHash,
    });
    prisma.user.update.mockResolvedValue({});

    const result = await service.changePassword('user-6', {
      currentPassword: 'OldPass@123',
      newPassword: 'NewPass@456',
    });

    expect(result).toEqual({ changed: true });
    expect(prisma.user.update).toHaveBeenCalledTimes(1);
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-6',
        action: 'AUTH_PASSWORD_CHANGED',
      }),
    );
  });

  it('logs out user and records AUTH_LOGOUT in audit logs', async () => {
    const result = await service.logout('user-8');
    expect(result).toEqual({ loggedOut: true });
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-8',
        action: 'AUTH_LOGOUT',
      }),
    );
  });

  it('returns non-enumerating response on forgotPassword for unknown email without writing audit log', async () => {
    prisma.user.findUnique.mockResolvedValue(null);

    const result = await service.forgotPassword({ email: 'nobody@kocsync.vn' });
    expect(result.accepted).toBe(true);
    expect(auditLog.record).not.toHaveBeenCalled();
  });

  it('records AUTH_FORGOT_PASSWORD_REQUESTED for active account on forgotPassword', async () => {
    prisma.user.findUnique.mockResolvedValue({ id: 'user-9', isActive: true });

    const result = await service.forgotPassword({ email: 'koc@kocsync.vn' });
    expect(result.accepted).toBe(true);
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: 'user-9',
        action: 'AUTH_FORGOT_PASSWORD_REQUESTED',
      }),
    );
  });
});
