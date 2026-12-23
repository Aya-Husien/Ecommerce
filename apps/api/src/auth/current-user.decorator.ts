import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import type { UserRole } from '../users/user.entity.js';

export interface AuthenticatedUser {
  id: string;
  role: UserRole;
}

/** The user that `JwtStrategy.validate` read from the access token. */
export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): AuthenticatedUser =>
    context.switchToHttp().getRequest<{ user: AuthenticatedUser }>().user,
);
