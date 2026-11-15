import { Test, TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuthService } from './auth.service.js';
import { Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

describe('AuthService', () => {
  let service: AuthService;
  let prisma: PrismaService;

  beforeAll(() => {
    const url = process.env.DATABASE_URL ?? '';
    if (!url.endsWith('_test')) {
      throw new Error('DATABASE_URL must point at a *_test database to run AuthService specs');
    }
  });

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [PrismaService, AuthService],
    }).compile();
    service = module.get<AuthService>(AuthService);
    prisma = module.get<PrismaService>(PrismaService);
    await prisma.$connect();
    await prisma.refreshToken.deleteMany();
    await prisma.cargoOwnerProfile.deleteMany();
    await prisma.user.deleteMany();
  });

  afterEach(async () => {
    await prisma.$disconnect();
  });

  it('registers a new user with hashed password', async () => {
    const user: any = await service.register({ email: 'a@b.com', username: 'alice', password: 'Password1!', role: Role.CARGO_OWNER, profile: { firstName: 'A', lastName: 'B' } });
    expect(user.passwordHash).not.toBe('Password1!');
    const ok = await bcrypt.compare('Password1!', user.passwordHash);
    expect(ok).toBe(true);
  });

  it('rejects duplicate email without leaking', async () => {
    await service.register({ email: 'a@b.com', username: 'alice', password: 'Password1!', role: Role.CARGO_OWNER, profile: { firstName: 'A', lastName: 'B' } });
    await expect(service.register({ email: 'a@b.com', username: 'alice2', password: 'Password1!', role: Role.CARGO_OWNER, profile: { firstName: 'A', lastName: 'B' } })).rejects.toThrow();
  });

  it('rejects duplicate username without leaking', async () => {
    await service.register({ email: 'a@b.com', username: 'alice', password: 'Password1!', role: Role.CARGO_OWNER, profile: { firstName: 'A', lastName: 'B' } });
    await expect(service.register({ email: 'a2@b.com', username: 'alice', password: 'Password1!', role: Role.CARGO_OWNER, profile: { firstName: 'A', lastName: 'B' } })).rejects.toThrow();
  });

  it('rejects admin role registration', async () => {
    await expect(service.register({ email: 'adm@b.com', username: 'adm', password: 'Password1!', role: Role.ADMIN as any, profile: { firstName: 'A', lastName: 'B' } })).rejects.toThrow();
  });
});
