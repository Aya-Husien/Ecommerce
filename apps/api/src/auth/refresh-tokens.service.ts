import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { ConfigType } from '@nestjs/config';
import { DataSource, type EntityManager, IsNull, MoreThan } from 'typeorm';
import authConfig from '../core/config/auth.config.js';
import { RefreshToken } from './refresh-token.entity.js';

const DAY_MS = 24 * 60 * 60 * 1000;

export interface RotatedToken {
  userId: string;
  refreshToken: string;
}

@Injectable()
export class RefreshTokensService {
  private readonly logger = new Logger(RefreshTokensService.name);

  constructor(
    private readonly dataSource: DataSource,
    @Inject(authConfig.KEY)
    private readonly config: ConfigType<typeof authConfig>,
  ) {}

  withUserLock<T>(
    userId: string,
    work: (manager: EntityManager) => Promise<T>,
  ): Promise<T> {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [userId],
      );
      return work(manager);
    });
  }

  startFamily(manager: EntityManager, userId: string): Promise<string> {
    return this.issue(manager, userId, randomUUID());
  }

  async rotate(token: string): Promise<RotatedToken | null> {
    const tokenHash = hashToken(token);
    const found = await this.findByHash(tokenHash);
    if (!found) return null;
    const { userId, familyId } = found;

    return this.withUserLock(userId, async (manager) => {
      const now = new Date();
      const { affected } = await manager.update(
        RefreshToken,
        { tokenHash, revokedAt: IsNull(), expiresAt: MoreThan(now) },
        { revokedAt: now },
      );
      if (affected !== 1) {
        await this.revoke(manager, { familyId });
        this.logger.warn(
          `Used or expired refresh token, session ended for user ${userId}`,
        );
        return null;
      }

      return {
        userId,
        refreshToken: await this.issue(manager, userId, familyId),
      };
    });
  }

  async endFamily(token: string): Promise<void> {
    const found = await this.findByHash(hashToken(token));
    if (!found) return;
    const { userId, familyId } = found;

    await this.withUserLock(userId, (manager) =>
      this.revoke(manager, { familyId }),
    );
  }

  endAllFamilies(manager: EntityManager, userId: string): Promise<void> {
    return this.revoke(manager, { userId });
  }

  private findByHash(tokenHash: string): Promise<RefreshToken | null> {
    return this.dataSource.manager.findOneBy(RefreshToken, { tokenHash });
  }

  private async revoke(
    manager: EntityManager,
    owner: { familyId: string } | { userId: string },
  ): Promise<void> {
    await manager.update(
      RefreshToken,
      { ...owner, revokedAt: IsNull() },
      { revokedAt: new Date() },
    );
  }

  private async issue(
    manager: EntityManager,
    userId: string,
    familyId: string,
  ): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    await manager.insert(RefreshToken, {
      userId,
      familyId,
      tokenHash: hashToken(token),
      expiresAt: new Date(Date.now() + this.config.refreshTtlDays * DAY_MS),
    });
    return token;
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
