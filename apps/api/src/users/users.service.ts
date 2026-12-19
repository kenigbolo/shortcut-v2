import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Role } from '@prisma/client';

function pickDefined(dto: any, fields: string[]): Record<string, any> {
  const out: Record<string, any> = {};
  for (const f of fields) {
    if (dto?.[f] !== undefined) out[f] = dto[f];
  }
  return out;
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private async ratingForUser(
    userId: string,
  ): Promise<{ average: number | null; count: number }> {
    const agg = await this.prisma.rating.aggregate({
      where: { rateeId: userId },
      _avg: { score: true },
      _count: { score: true },
    });
    const count = agg._count.score;
    return {
      average:
        count === 0 ? null : Math.round((agg._avg.score ?? 0) * 10) / 10,
      count,
    };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { cargoProfile: true, shipProfile: true, brokerProfile: true },
    });
    if (!user) return null;
    const {
      passwordHash: _pw,
      refreshTokens: _rt,
      cargoProfile,
      shipProfile,
      brokerProfile,
      ...rest
    } = user as any;
    let profile: any = null;
    if (user.role === Role.CARGO_OWNER) profile = cargoProfile;
    else if (user.role === Role.SHIP_OWNER) profile = shipProfile;
    else if (user.role === Role.BROKER) profile = brokerProfile;
    return {
      ...rest,
      cargoProfile,
      shipProfile,
      brokerProfile,
      profile,
      rating: await this.ratingForUser(userId),
    };
  }

  async getPublic(id: string) {
    const user = await this.prisma.user.findUnique({
      where: { id },
      include: { cargoProfile: true, shipProfile: true, brokerProfile: true },
    });
    if (!user) throw new NotFoundException();

    let profile: any = null;
    if (user.role === Role.CARGO_OWNER) profile = user.cargoProfile;
    else if (user.role === Role.SHIP_OWNER) profile = user.shipProfile;
    else if (user.role === Role.BROKER) profile = user.brokerProfile;

    const publicProfile = profile
      ? {
          firstName: profile.firstName,
          lastName: profile.lastName,
          country: profile.country ?? null,
          company: profile.company ?? null,
          ...(user.role === Role.SHIP_OWNER
            ? { companyName: profile.companyName ?? null }
            : {}),
        }
      : null;

    return {
      username: user.username,
      role: user.role,
      verified: user.verified,
      profile: publicProfile,
      rating: await this.ratingForUser(id),
    };
  }

  async updateProfile(userId: string, dto: any) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException();

    if (user.role === Role.CARGO_OWNER) {
      const data = pickDefined(dto, ['firstName', 'lastName', 'phone', 'country', 'company']);
      const existing = await this.prisma.cargoOwnerProfile.findUnique({ where: { userId } });
      await this.prisma.cargoOwnerProfile.upsert({
        where: { userId },
        create: {
          userId,
          firstName: dto?.firstName ?? existing?.firstName ?? '',
          lastName: dto?.lastName ?? existing?.lastName ?? '',
          phone: dto?.phone ?? existing?.phone ?? undefined,
          country: dto?.country ?? existing?.country ?? undefined,
          company: dto?.company ?? existing?.company ?? undefined,
        },
        update: data,
      });
    } else if (user.role === Role.SHIP_OWNER) {
      const data = pickDefined(dto, ['firstName', 'lastName', 'phone', 'country', 'company', 'companyName', 'companyAddress']);
      const existing = await this.prisma.shipOwnerProfile.findUnique({ where: { userId } });
      await this.prisma.shipOwnerProfile.upsert({
        where: { userId },
        create: {
          userId,
          firstName: dto?.firstName ?? existing?.firstName ?? '',
          lastName: dto?.lastName ?? existing?.lastName ?? '',
          phone: dto?.phone ?? existing?.phone ?? undefined,
          country: dto?.country ?? existing?.country ?? undefined,
          company: dto?.company ?? existing?.company ?? undefined,
          companyName: dto?.companyName ?? existing?.companyName ?? undefined,
          companyAddress: dto?.companyAddress ?? existing?.companyAddress ?? undefined,
        },
        update: data,
      });
    } else if (user.role === Role.BROKER) {
      const data = pickDefined(dto, ['firstName', 'lastName', 'phone', 'country', 'company']);
      const existing = await this.prisma.brokerProfile.findUnique({ where: { userId } });
      await this.prisma.brokerProfile.upsert({
        where: { userId },
        create: {
          userId,
          firstName: dto?.firstName ?? existing?.firstName ?? '',
          lastName: dto?.lastName ?? existing?.lastName ?? '',
          phone: dto?.phone ?? existing?.phone ?? undefined,
          country: dto?.country ?? existing?.country ?? undefined,
          company: dto?.company ?? existing?.company ?? undefined,
        },
        update: data,
      });
    }

    return this.getMe(userId);
  }
}
