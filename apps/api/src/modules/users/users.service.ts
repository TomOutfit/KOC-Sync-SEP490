import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, UserRole } from '@prisma/client';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { PrismaService } from '../../common/prisma/prisma.service';
import { StorageService } from '../../common/storage/storage.service';
import { CreateAvatarUploadDto } from './dto/create-avatar-upload.dto';
import { UpdateMyProfileDto } from './dto/update-my-profile.dto';

const profileSelect = {
  id: true,
  fullName: true,
  email: true,
  role: true,
  avatarUrl: true,
  isActive: true,
  createdAt: true,
  kocProfile: {
    select: {
      handleTiktok: true,
      followersCount: true,
      engagementRate: true,
      niche: true,
      bankBin: true,
      bankAccount: true,
    },
  },
} as const;

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly storage: StorageService,
  ) {}

  async getMyProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: profileSelect,
    });

    if (!user) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'User not found',
      });
    }
    this.assertActive(user.isActive);

    return this.toProfileResponse(user);
  }

  async updateMyProfile(userId: string, dto: UpdateMyProfileDto) {
    const hasUserChanges =
      dto.fullName !== undefined || dto.storageKey !== undefined;
    const hasBankChanges = dto.bankBin !== undefined || dto.bankAccount !== undefined;
    if (!hasUserChanges && !hasBankChanges) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'At least one profile field must be provided',
      });
    }
    if (dto.fullName !== undefined && dto.fullName.trim().length < 2) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Full name must contain at least 2 non-whitespace characters',
      });
    }

    const currentUser = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        role: true,
        isActive: true,
        avatarUrl: true,
        kocProfile: { select: { userId: true } },
      },
    });
    if (!currentUser) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'User not found',
      });
    }
    this.assertActive(currentUser.isActive);

    // Check DB role (not JWT claim) so stale tokens cannot bypass role restrictions.
    if (hasBankChanges && currentUser.role !== UserRole.KOC) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Bank configuration is only available for KOC accounts',
      });
    }
    if (hasBankChanges && !currentUser.kocProfile) {
      throw new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'KOC profile is not configured for this account',
      });
    }

    // Verify the object really exists in MinIO and is a real image before the
    // profile points at it; otherwise a client could save a dangling avatar link.
    const avatarUrl =
      dto.storageKey === undefined
        ? undefined
        : await this.storage.resolveUploadedAvatarUrl(userId, dto.storageKey);

    await this.prisma.$transaction(async (transaction) => {
      if (dto.fullName !== undefined || avatarUrl !== undefined) {
        await transaction.user.update({
          where: { id: userId },
          data: {
            ...(dto.fullName !== undefined ? { fullName: dto.fullName } : {}),
            ...(avatarUrl !== undefined ? { avatarUrl } : {}),
          },
        });
      }

      if (hasBankChanges) {
        await transaction.kocProfile.update({
          where: { userId },
          data: {
            ...(dto.bankBin !== undefined ? { bankBin: dto.bankBin } : {}),
            ...(dto.bankAccount !== undefined ? { bankAccount: dto.bankAccount } : {}),
          },
        });
      }
    });

    if (dto.storageKey !== undefined) {
      await this.storage.deleteAvatarByUrlQuietly(
        userId,
        currentUser.avatarUrl,
        dto.storageKey,
      );
    }

    await this.auditLog.record({
      actorId: userId,
      action: 'USER_PROFILE_UPDATED',
      entityType: 'User',
      entityId: userId,
      metadata: {
        changedFields: [
          ...(dto.fullName !== undefined ? ['fullName'] : []),
          ...(dto.storageKey !== undefined ? ['avatarUrl'] : []),
          ...(dto.bankBin !== undefined ? ['bankBin'] : []),
          ...(dto.bankAccount !== undefined ? ['bankAccount'] : []),
        ],
      },
    });

    return this.getMyProfile(userId);
  }

  async createAvatarUpload(userId: string, dto: CreateAvatarUploadDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { isActive: true },
    });
    if (!user) {
      throw new NotFoundException({
        code: 'RESOURCE_NOT_FOUND',
        message: 'User not found',
      });
    }
    this.assertActive(user.isActive);

    const upload = await this.storage.createAvatarUpload(
      userId,
      dto.contentType,
      dto.contentLength,
    );
    await this.auditLog.record({
      actorId: userId,
      action: 'USER_AVATAR_UPLOAD_PRESIGNED',
      entityType: 'User',
      entityId: userId,
      metadata: { storageKey: upload.storageKey, contentType: dto.contentType },
    });
    return upload;
  }

  private assertActive(isActive: boolean): void {
    if (!isActive) {
      throw new ForbiddenException({
        code: 'ACCOUNT_DISABLED',
        message: 'Your account has been deactivated. Contact an administrator.',
      });
    }
  }

  /**
   * Canonical profile response shared by `GET /users/me`, `PATCH /users/me`
   * and the deprecated `GET /auth/me` alias, so Web and Mobile parse one shape.
   */
  private toProfileResponse(user: Prisma.UserGetPayload<{ select: typeof profileSelect }>) {
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      avatarUrl: user.avatarUrl,
      isActive: user.isActive,
      createdAt: user.createdAt,
      kocProfile: user.kocProfile
        ? {
            handleTiktok: user.kocProfile.handleTiktok,
            followersCount: user.kocProfile.followersCount,
            engagementRate: Number(user.kocProfile.engagementRate),
            niche: user.kocProfile.niche,
            bankBin: user.kocProfile.bankBin,
            bankAccount: user.kocProfile.bankAccount,
          }
        : null,
    };
  }
}
