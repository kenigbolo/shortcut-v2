import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CargoStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionsService } from '../auctions/auctions.service.js';
import { CreateCargoDto } from './dto/create-cargo.dto.js';
import { UpdateCargoDto } from './dto/update-cargo.dto.js';
import { ListCargosDto } from './dto/list-cargos.dto.js';

const portSelect = {
  id: true,
  name: true,
  country: true,
} satisfies Prisma.PortSelect;

const cargoInclude = {
  presentPort: { select: portSelect },
  destinationPort: { select: portSelect },
} satisfies Prisma.CargoInclude;

const cargoDetailInclude = {
  ...cargoInclude,
  owner: { select: { id: true, username: true } },
} satisfies Prisma.CargoInclude;

type CargoWithPorts = Prisma.CargoGetPayload<{ include: typeof cargoInclude }>;
type CargoDetail = Prisma.CargoGetPayload<{
  include: typeof cargoDetailInclude;
}>;

@Injectable()
export class CargosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auctions: AuctionsService,
  ) {}

  async create(userId: string, dto: CreateCargoDto) {
    await this.assertPortsExist(dto.presentPortId, dto.destinationPortId);

    const cargo = await this.prisma.$transaction(async (tx) => {
      const cargo = await tx.cargo.create({
        data: {
          ownerId: userId,
          weight: dto.weight,
          volume: dto.volume ?? null,
          density: dto.density ?? null,
          type: dto.type,
          presentPortId: dto.presentPortId,
          destinationPortId: dto.destinationPortId,
          arrivalDate: dto.arrivalDate,
          description: dto.description ?? null,
        },
        include: cargoDetailInclude,
      });

      // Auction ends when the cargo arrives.
      await tx.auction.create({
        data: { cargoId: cargo.id, endsAt: dto.arrivalDate },
      });

      return cargo;
    });

    const auction = await this.auctions.summaryForListing(
      'cargo',
      cargo.id,
      userId,
    );
    return { ...this.toResponse(cargo, true), auction };
  }

  async findAll(query: ListCargosDto, userId?: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const mine = query.owner === 'me';

    if (mine && !userId) {
      throw new UnauthorizedException(
        'Authentication is required for owner=me',
      );
    }

    const where: Prisma.CargoWhereInput = {};

    if (query.presentPort) {
      where.presentPort = {
        is: { OR: [{ id: query.presentPort }, { name: query.presentPort }] },
      };
    }
    if (query.destinationPort) {
      where.destinationPort = {
        is: {
          OR: [{ id: query.destinationPort }, { name: query.destinationPort }],
        },
      };
    }
    if (query.type) where.type = query.type;
    if (query.minWeight || query.maxWeight) {
      where.weight = {
        ...(query.minWeight ? { gte: query.minWeight } : {}),
        ...(query.maxWeight ? { lte: query.maxWeight } : {}),
      };
    }
    if (query.fromDate || query.toDate) {
      where.arrivalDate = {
        ...(query.fromDate ? { gte: new Date(query.fromDate) } : {}),
        ...(query.toDate ? { lte: new Date(query.toDate) } : {}),
      };
    }

    if (mine) {
      where.ownerId = userId;
      if (query.status) where.status = query.status;
    } else {
      // Public browse never exposes non-OPEN listings, even when a caller asks
      // for another status explicitly.
      const status = query.status ?? CargoStatus.OPEN;
      if (status !== CargoStatus.OPEN) {
        return { data: [], total: 0, page, limit };
      }
      where.status = CargoStatus.OPEN;
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.cargo.findMany({
        where,
        include: cargoInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.cargo.count({ where }),
    ]);

    return {
      data: data.map((cargo) => this.toResponse(cargo)),
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, userId?: string, role?: string) {
    const cargo = await this.prisma.cargo.findUnique({
      where: { id },
      include: cargoDetailInclude,
    });
    if (!cargo) throw new NotFoundException('Cargo not found');

    const isOwner = userId !== undefined && cargo.ownerId === userId;
    const isAdmin = role === Role.ADMIN;
    if (cargo.status !== CargoStatus.OPEN && !isOwner && !isAdmin) {
      // Hide non-OPEN listings from everyone except their owner/admin.
      throw new NotFoundException('Cargo not found');
    }

    const auction = await this.auctions.summaryForListing(
      'cargo',
      id,
      userId,
    );
    return { ...this.toResponse(cargo, true), auction };
  }

  async update(id: string, userId: string, dto: UpdateCargoDto) {
    const cargo = await this.prisma.cargo.findUnique({ where: { id } });
    if (!cargo) throw new NotFoundException('Cargo not found');
    if (cargo.ownerId !== userId) {
      throw new ForbiddenException('You do not own this cargo');
    }

    if (
      dto.status !== undefined &&
      dto.status !== cargo.status &&
      cargo.status === CargoStatus.CANCELLED
    ) {
      throw new BadRequestException('A cancelled cargo cannot be reopened');
    }

    // `PartialType` makes every field optional, and class-validator's
    // `@IsOptional()` also skips explicit nulls. Required columns must not be
    // nulled out (Prisma would otherwise raise a 500).
    const requiredFields = [
      'weight',
      'type',
      'presentPortId',
      'destinationPortId',
      'arrivalDate',
      'status',
    ] as const;
    for (const field of requiredFields) {
      if ((dto as Record<string, unknown>)[field] === null) {
        throw new BadRequestException(`${field} cannot be null`);
      }
    }

    await this.assertPortsExist(
      ...[dto.presentPortId, dto.destinationPortId].filter(
        (portId): portId is string => portId !== undefined,
      ),
    );

    const data: Prisma.CargoUncheckedUpdateInput = {};
    if (dto.weight !== undefined) data.weight = dto.weight;
    if (dto.volume !== undefined) data.volume = dto.volume;
    if (dto.density !== undefined) data.density = dto.density;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.presentPortId !== undefined) data.presentPortId = dto.presentPortId;
    if (dto.destinationPortId !== undefined) {
      data.destinationPortId = dto.destinationPortId;
    }
    if (dto.arrivalDate !== undefined) data.arrivalDate = dto.arrivalDate;
    if (dto.description !== undefined) data.description = dto.description;
    if (dto.status !== undefined) data.status = dto.status;

    // A listing leaving OPEN cancels its auction work, in one transaction.
    const leavingOpen =
      dto.status !== undefined &&
      dto.status !== CargoStatus.OPEN &&
      cargo.status === CargoStatus.OPEN;

    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.cargo.update({
        where: { id },
        data,
        include: cargoDetailInclude,
      });
      if (leavingOpen) {
        await this.auctions.cancelForListing(tx, 'cargo', id);
      }
      return updated;
    });

    return this.toResponse(updated, true);
  }

  async cancel(id: string, userId: string) {
    const cargo = await this.prisma.cargo.findUnique({ where: { id } });
    if (!cargo) throw new NotFoundException('Cargo not found');
    if (cargo.ownerId !== userId) {
      throw new ForbiddenException('You do not own this cargo');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.cargo.update({
        where: { id },
        data: { status: CargoStatus.CANCELLED },
        include: cargoDetailInclude,
      });
      await this.auctions.cancelForListing(tx, 'cargo', id);
      return updated;
    });

    return this.toResponse(updated, true);
  }

  private async assertPortsExist(...portIds: string[]) {
    const unique = [...new Set(portIds)];
    if (unique.length === 0) return;

    const found = await this.prisma.port.findMany({
      where: { id: { in: unique } },
      select: { id: true },
    });
    if (found.length !== unique.length) {
      throw new BadRequestException('One or more ports do not exist');
    }
  }

  private toResponse(
    cargo: CargoWithPorts | CargoDetail,
    includeOwner = false,
  ) {
    const { presentPort, destinationPort, owner, ...rest } =
      cargo as CargoDetail;
    return {
      id: rest.id,
      ownerId: rest.ownerId,
      weight: rest.weight.toString(),
      volume: rest.volume?.toString() ?? null,
      density: rest.density?.toString() ?? null,
      type: rest.type,
      presentPort,
      destinationPort,
      arrivalDate: rest.arrivalDate,
      status: rest.status,
      description: rest.description,
      createdAt: rest.createdAt,
      updatedAt: rest.updatedAt,
      ...(includeOwner && owner ? { owner } : {}),
    };
  }
}
