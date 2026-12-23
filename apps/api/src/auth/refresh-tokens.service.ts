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

  startFamily(userId: string): Promise<string> {
    return this.issue(this.dataSource.manager, userId, randomUUID());
  }

 
  rotate(token: string): Promise<RotatedToken | null> {
    const tokenHash = hashToken(token);

    return this.dataSource.transaction(async (manager) => {
      const found = await manager.findOneBy(RefreshToken, { tokenHash });
      if (!found) return null;
      await lockFamily(manager, found.familyId);

      const now = new Date();
      const { affected } = await manager.update(
        RefreshToken,
        { tokenHash, revokedAt: IsNull(), expiresAt: MoreThan(now) },
        { revokedAt: now },
      );
      if (affected !== 1) {
        await revokeFamily(manager, found.familyId);
        this.logger.warn(
          `Used or expired refresh token, session ended for user ${found.userId}`,
        );
        return null;
      }

      return {
        userId: found.userId,
        refreshToken: await this.issue(manager, found.userId, found.familyId),
      };
    });
  }
  
  async endFamily(token: string): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const found = await manager.findOneBy(RefreshToken, {
        tokenHash: hashToken(token),
      });
      if (!found) return;
      await lockFamily(manager, found.familyId);
      await revokeFamily(manager, found.familyId);
    });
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

async function lockFamily(
  manager: EntityManager,
  familyId: string,
): Promise<void> {
  await manager.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    familyId,
  ]);
}

async function revokeFamily(
  manager: EntityManager,
  familyId: string,
): Promise<void> {
  await manager.update(
    RefreshToken,
    { familyId, revokedAt: IsNull() },
    { revokedAt: new Date() },
  );
}
