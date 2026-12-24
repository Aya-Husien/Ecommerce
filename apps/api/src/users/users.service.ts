import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { type EntityManager, Repository } from 'typeorm';
import { throwIfDuplicate } from '@app/common';
import { User } from './user.entity.js';

export interface CreateUserInput {
  name: string;
  email: string;
  passwordHash: string;
}

@Injectable()
export class UsersService {
  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
  ) {}

  async create(input: CreateUserInput): Promise<User> {
    const email = normalizeEmail(input.email);
    try {
      const { identifiers } = await this.users.insert({
        name: input.name,
        email,
        passwordHash: input.passwordHash,
      });
      return await this.users.findOneByOrFail({ id: identifiers[0].id });
    } catch (error) {
      throwIfDuplicate(
        error,
        'EMAIL_TAKEN',
        'This email is already registered',
      );
      throw error;
    }
  }

  findByEmail(email: string): Promise<User | null> {
    return this.users.findOneBy({ email: normalizeEmail(email) });
  }

  findById(id: string): Promise<User | null> {
    return this.users.findOneBy({ id });
  }

  findByEmailWithPassword(email: string): Promise<User | null> {
    return this.selectWithPassword()
      .where('user.email = :email', { email: normalizeEmail(email) })
      .getOne();
  }

  findByIdWithPassword(id: string): Promise<User | null> {
    return this.selectWithPassword().where('user.id = :id', { id }).getOne();
  }

  hasPasswordHash(
    manager: EntityManager,
    id: string,
    passwordHash: string,
  ): Promise<boolean> {
    return manager.existsBy(User, { id, passwordHash });
  }

  async replacePasswordHash(
    manager: EntityManager,
    id: string,
    oldHash: string,
    newHash: string,
  ): Promise<boolean> {
    const { affected } = await manager.update(
      User,
      { id, passwordHash: oldHash },
      { passwordHash: newHash },
    );
    return affected === 1;
  }

  private selectWithPassword() {
    return this.users.createQueryBuilder('user').addSelect('user.passwordHash');
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
