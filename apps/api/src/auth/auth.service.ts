import { randomBytes } from 'node:crypto';
import { HttpStatus, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import argon2 from 'argon2';
import { AppException } from '@app/common';
import type { User } from '../users/user.entity.js';
import { UsersService } from '../users/users.service.js';
import type { ChangePasswordDto } from './dto/change-password.dto.js';
import type { LoginDto } from './dto/login.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import type { TokensResponseDto } from './dto/tokens-response.dto.js';
import type { AccessTokenPayload } from './jwt.strategy.js';
import { RefreshTokensService } from './refresh-tokens.service.js';

@Injectable()
export class AuthService {
  private readonly dummyHash = argon2.hash(randomBytes(16));

  constructor(
    private readonly users: UsersService,
    private readonly refreshTokens: RefreshTokensService,
    private readonly jwt: JwtService,
  ) {}

  async register(dto: RegisterDto): Promise<User> {
    const passwordHash = await argon2.hash(dto.password);
    return this.users.create({
      name: dto.name,
      email: dto.email,
      passwordHash,
    });
  }

  async login(dto: LoginDto): Promise<TokensResponseDto> {
    const user = await this.users.findByEmailWithPassword(dto.email);
    const isValid = await argon2.verify(
      user?.passwordHash ?? (await this.dummyHash),
      dto.password,
    );
    if (!user || !isValid) {
      throw invalidCredentials();
    }

    const refreshToken = await this.refreshTokens.withUserLock(
      user.id,
      async (manager) => {
        const isCurrent = await this.users.hasPasswordHash(
          manager,
          user.id,
          user.passwordHash,
        );
        if (!isCurrent) throw invalidCredentials();
        return this.refreshTokens.startFamily(manager, user.id);
      },
    );
    return { accessToken: await this.signAccessToken(user), refreshToken };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<TokensResponseDto> {
    const user = await this.users.findByIdWithPassword(userId);
    if (!user) {
      throw new UnauthorizedException();
    }
    if (!(await argon2.verify(user.passwordHash, dto.currentPassword))) {
      throw wrongCurrentPassword();
    }
    if (dto.newPassword === dto.currentPassword) {
      throw new AppException(
        HttpStatus.BAD_REQUEST,
        'PASSWORD_UNCHANGED',
        'The new password must be different from the current one',
      );
    }

    const newHash = await argon2.hash(dto.newPassword);
    const refreshToken = await this.refreshTokens.withUserLock(
      user.id,
      async (manager) => {
        const isReplaced = await this.users.replacePasswordHash(
          manager,
          user.id,
          user.passwordHash,
          newHash,
        );
        if (!isReplaced) throw wrongCurrentPassword();
        await this.refreshTokens.endAllFamilies(manager, user.id);
        return this.refreshTokens.startFamily(manager, user.id);
      },
    );
    return { accessToken: await this.signAccessToken(user), refreshToken };
  }

  logoutAll(userId: string): Promise<void> {
    return this.refreshTokens.withUserLock(userId, (manager) =>
      this.refreshTokens.endAllFamilies(manager, userId),
    );
  }

  async refresh(token: string): Promise<TokensResponseDto> {
    const rotated = await this.refreshTokens.rotate(token);

    const user = rotated && (await this.users.findById(rotated.userId));
    if (!user) {
      throw new AppException(
        HttpStatus.UNAUTHORIZED,
        'INVALID_REFRESH_TOKEN',
        'The refresh token is invalid or expired',
      );
    }

    return {
      accessToken: await this.signAccessToken(user),
      refreshToken: rotated.refreshToken,
    };
  }

  logout(token: string): Promise<void> {
    return this.refreshTokens.endFamily(token);
  }

  async getUser(id: string): Promise<User> {
    const user = await this.users.findById(id);
    if (!user) {
      throw new UnauthorizedException();
    }
    return user;
  }

  private signAccessToken(user: User): Promise<string> {
    const payload: AccessTokenPayload = { sub: user.id, role: user.role };
    return this.jwt.signAsync(payload);
  }
}

function invalidCredentials(): AppException {
  return new AppException(
    HttpStatus.UNAUTHORIZED,
    'INVALID_CREDENTIALS',
    'Wrong email or password',
  );
}

function wrongCurrentPassword(): AppException {
  return new AppException(
    HttpStatus.BAD_REQUEST,
    'WRONG_CURRENT_PASSWORD',
    'The current password is wrong',
  );
}
