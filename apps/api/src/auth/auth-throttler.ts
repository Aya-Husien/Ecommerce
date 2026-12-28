import { type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import {
  minutes,
  normalizeIp,
  ThrottlerGuard,
  type ThrottlerLimitDetail,
  type ThrottlerOptions,
} from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AppException } from '@app/common';
import type { AuthenticatedUser } from './current-user.decorator.js';

const WINDOW = minutes(15);

export const authThrottlers: ThrottlerOptions[] = [
  { name: 'ip', limit: 30, ttl: WINDOW },
  {
    name: 'account',
    limit: 5,
    ttl: WINDOW,
    getTracker: (req) => accountOf(req as Request),
  },
];

@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected override throwThrottlingException(
    context: ExecutionContext,
    { timeToBlockExpire }: ThrottlerLimitDetail,
  ): Promise<void> {
    context
      .switchToHttp()
      .getResponse<Response>()
      .setHeader('Retry-After', timeToBlockExpire);
    throw new AppException(
      HttpStatus.TOO_MANY_REQUESTS,
      'TOO_MANY_ATTEMPTS',
      'Too many attempts, try again later',
    );
  }
}

function accountOf(req: Request): string {
  const user = req.user as AuthenticatedUser | undefined;
  if (user) return user.id;

  const { email } = (req.body ?? {}) as { email?: unknown };
  const name = typeof email === 'string' ? email.toLowerCase() : '';
  return `${normalizeIp(req.ip ?? '')}|${name}`;
}
