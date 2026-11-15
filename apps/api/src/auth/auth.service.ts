import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Role, User } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import * as crypto from 'crypto';

const BCRYPT_COST = 12;
const ACCESS_TTL = '15m';
const REFRESH_TTL = '7d';
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

@Injectable()
export class AuthService {
  constructor(private readonly prisma: PrismaService) {}

  async register(dto: {
    email: string;
    username: string;
    password: string;
    role: Role;
    profile?: any;
  }): Promise<User & TokenPair> {
    const allowed: Role[] = [Role.CARGO_OWNER, Role.SHIP_OWNER, Role.BROKER];
    if (!allowed.includes(dto.role)) throw new UnauthorizedException();
    const email = dto.email.trim().toLowerCase();
    const username = dto.username.trim();
    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_COST);
    let user: User;
    try {
      user = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: {
            email,
            username,
            passwordHash,
            role: dto.role,
          },
        });
        if (dto.profile) {
          const p = dto.profile;
          if (dto.role === Role.CARGO_OWNER) {
            await tx.cargoOwnerProfile.create({
              data: { userId: created.id, firstName: p.firstName, lastName: p.lastName, phone: p.phone, country: p.country, company: p.company },
            });
          } else if (dto.role === Role.SHIP_OWNER) {
            await tx.shipOwnerProfile.create({
              data: { userId: created.id, firstName: p.firstName, lastName: p.lastName, phone: p.phone, country: p.country, company: p.company, companyName: p.companyName, companyAddress: p.companyAddress },
            });
          } else if (dto.role === Role.BROKER) {
            await tx.brokerProfile.create({
              data: { userId: created.id, firstName: p.firstName, lastName: p.lastName, phone: p.phone, country: p.country, company: p.company },
            });
          }
        }
        return created;
      });
    } catch (e: any) {
      // Prisma unique constraint violation -> generic unauthorized (no enumeration)
      if (e?.code === 'P2002') {
        throw new UnauthorizedException();
      }
      throw e;
    }

    const tokens = await this.issueTokens(user);
    return Object.assign(user, tokens);
  }

  async login(dto: { email: string; password: string }): Promise<(User & TokenPair) | null> {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.trim().toLowerCase() } });
    if (!user) throw new UnauthorizedException();
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException();
    const tokens = await this.issueTokens(user);
    return Object.assign(user, tokens);
  }

  async issueTokens(user: User): Promise<TokenPair> {
    const accessSecret = process.env.JWT_ACCESS_SECRET;
    if (!accessSecret) throw new Error('JWT_ACCESS_SECRET not set');
    const refreshSecret = process.env.JWT_REFRESH_SECRET;
    if (!refreshSecret) throw new Error('JWT_REFRESH_SECRET not set');
    const accessToken = jwt.sign({ sub: user.id, role: user.role, email: user.email, type: 'access', jti: crypto.randomUUID() }, accessSecret, { expiresIn: ACCESS_TTL });
    const refreshToken = jwt.sign({ sub: user.id, type: 'refresh', jti: crypto.randomUUID() }, refreshSecret, { expiresIn: REFRESH_TTL });
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await this.prisma.refreshToken.create({
      data: { userId: user.id, tokenHash, expiresAt: new Date(Date.now() + REFRESH_TTL_MS) },
    });
    return { accessToken, refreshToken };
  }

  async refresh(refreshToken: string): Promise<TokenPair> {
    const refreshSecret = process.env.JWT_REFRESH_SECRET;
    if (!refreshSecret) throw new Error('JWT_REFRESH_SECRET not set');
    let payload: any;
    try {
      payload = jwt.verify(refreshToken, refreshSecret);
    } catch {
      throw new UnauthorizedException();
    }
    if (payload?.type !== 'refresh') throw new UnauthorizedException();

    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash } });
    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException();
    }
    if (stored.userId !== payload.sub) {
      throw new UnauthorizedException();
    }
    if (stored.revoked) {
      // reuse detection: revoke all tokens for user
      await this.prisma.refreshToken.updateMany({ where: { userId: stored.userId }, data: { revoked: true } });
      throw new UnauthorizedException();
    }
    // conditional revoke
    const result = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revoked: false },
      data: { revoked: true },
    });
    if (result.count === 0) {
      await this.prisma.refreshToken.updateMany({ where: { userId: stored.userId }, data: { revoked: true } });
      throw new UnauthorizedException();
    }

    // cleanup expired revoked rows (best-effort)
    await this.prisma.refreshToken.deleteMany({
      where: { expiresAt: { lt: new Date() }, revoked: true },
    });

    const user = await this.prisma.user.findUnique({ where: { id: payload.sub } });
    if (!user) throw new UnauthorizedException();
    return this.issueTokens(user);
  }

  async logout(refreshToken?: string): Promise<void> {
    if (!refreshToken) return;
    const tokenHash = crypto.createHash('sha256').update(refreshToken).digest('hex');
    await this.prisma.refreshToken.updateMany({ where: { tokenHash }, data: { revoked: true } });
    await this.prisma.refreshToken.deleteMany({ where: { expiresAt: { lt: new Date() }, revoked: true } });
  }

  async validateAccessToken(token: string): Promise<any> {
    const accessSecret = process.env.JWT_ACCESS_SECRET;
    if (!accessSecret) throw new Error('JWT_ACCESS_SECRET not set');
    return jwt.verify(token, accessSecret);
  }
}
