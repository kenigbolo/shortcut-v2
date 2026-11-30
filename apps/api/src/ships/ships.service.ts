import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { Prisma, Role, ShipStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionsService } from '../auctions/auctions.service.js';
import { CreateShipDto } from './dto/create-ship.dto.js';
import { UpdateShipDto } from './dto/update-ship.dto.js';
import { ListShipsDto } from './dto/list-ships.dto.js';

const portSelect = {
  id: true,
  name: true,
  country: true,
} satisfies Prisma.PortSelect;

const shipInclude = {
  presentPort: { select: portSelect },
  destinationPort: { select: portSelect },
} satisfies Prisma.ShipInclude;

const shipDetailInclude = {
  ...shipInclude,
  owner: { select: { id: true, username: true } },
} satisfies Prisma.ShipInclude;

type ShipWithPorts = Prisma.ShipGetPayload<{ include: typeof shipInclude }>;
type ShipDetail = Prisma.ShipGetPayload<{
  include: typeof shipDetailInclude;
}>;

@Injectable()
export class ShipsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auctions: AuctionsService,
  ) {}

  async create(userId: string, dto: CreateShipDto) {
    await this.assertPortsExist(
      ...[dto.presentPortId, dto.destinationPortId].filter(
        (portId): portId is string => typeof portId === 'string',
      ),
    );
    this.assertSpaceWithinDeadweight(dto.availableSpace, dto.deadWeight);

    const ship = await this.prisma.$transaction(async (tx) => {
      const ship = await tx.ship.create({
        data: {
          ownerId: userId,
          grossTonne: dto.grossTonne,
          deadWeight: dto.deadWeight,
          imo: dto.imo ?? null,
          type: dto.type,
          presentPortId: dto.presentPortId,
          destinationPortId: dto.destinationPortId ?? null,
          departureDate: dto.departureDate,
          availableSpace: dto.availableSpace,
          price: dto.price ?? null,
        },
        include: shipDetailInclude,
      });

      // Auction ends when the ship departs.
      await tx.auction.create({
        data: { shipId: ship.id, endsAt: dto.departureDate },
      });

      return ship;
    });

    const auction = await this.auctions.summaryForListing(
      'ship',
      ship.id,
      userId,
    );
    return { ...this.toResponse(ship, true), auction };
  }

  async findAll(query: ListShipsDto, userId?: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const mine = query.owner === 'me';

    if (mine && !userId) {
      throw new UnauthorizedException(
        'Authentication is required for owner=me',
      );
    }

    const where: Prisma.ShipWhereInput = {};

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
    if (query.minSpace || query.maxSpace) {
      where.availableSpace = {
        ...(query.minSpace ? { gte: query.minSpace } : {}),
        ...(query.maxSpace ? { lte: query.maxSpace } : {}),
      };
    }
    if (query.fromDate || query.toDate) {
      where.departureDate = {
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
      const status = query.status ?? ShipStatus.OPEN;
      if (status !== ShipStatus.OPEN) {
        return { data: [], total: 0, page, limit };
      }
      where.status = ShipStatus.OPEN;
    }

    const [data, total] = await this.prisma.$transaction([
      this.prisma.ship.findMany({
        where,
        include: shipInclude,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ship.count({ where }),
    ]);

    return {
      data: data.map((ship) => this.toResponse(ship)),
      total,
      page,
      limit,
    };
  }

  async findOne(id: string, userId?: string, role?: string) {
    const ship = await this.prisma.ship.findUnique({
      where: { id },
      include: shipDetailInclude,
    });
    if (!ship) throw new NotFoundException('Ship not found');

    const isOwner = userId !== undefined && ship.ownerId === userId;
    const isAdmin = role === Role.ADMIN;
    if (ship.status !== ShipStatus.OPEN && !isOwner && !isAdmin) {
      // Hide non-OPEN listings from everyone except their owner/admin.
      throw new NotFoundException('Ship not found');
    }

    const auction = await this.auctions.summaryForListing('ship', id, userId);
    return { ...this.toResponse(ship, true), auction };
  }

  async update(id: string, userId: string, dto: UpdateShipDto) {
    const ship = await this.prisma.ship.findUnique({ where: { id } });
    if (!ship) throw new NotFoundException('Ship not found');
    if (ship.ownerId !== userId) {
      throw new ForbiddenException('You do not own this ship');
    }

    if (
      dto.status !== undefined &&
      dto.status !== ship.status &&
      ship.status === ShipStatus.CANCELLED
    ) {
      throw new BadRequestException('A cancelled ship cannot be reopened');
    }

    // `PartialType` makes every field optional, and class-validator's
    // `@IsOptional()` also skips explicit nulls. Required columns must not be
    // nulled out (Prisma would otherwise raise a 500).
    const requiredFields = [
      'grossTonne',
      'deadWeight',
      'type',
      'presentPortId',
      'departureDate',
      'availableSpace',
      'status',
    ] as const;
    for (const field of requiredFields) {
      if ((dto as Record<string, unknown>)[field] === null) {
        throw new BadRequestException(`${field} cannot be null`);
      }
    }

    await this.assertPortsExist(
      ...[dto.presentPortId, dto.destinationPortId].filter(
        (portId): portId is string => typeof portId === 'string',
      ),
    );

    // Check against the effective post-update values so neither raising
    // availableSpace nor lowering deadWeight can break the invariant.
    this.assertSpaceWithinDeadweight(
      dto.availableSpace ?? ship.availableSpace.toString(),
      dto.deadWeight ?? ship.deadWeight.toString(),
    );

    const data: Prisma.ShipUncheckedUpdateInput = {};
    if (dto.grossTonne !== undefined) data.grossTonne = dto.grossTonne;
    if (dto.deadWeight !== undefined) data.deadWeight = dto.deadWeight;
    if (dto.imo !== undefined) data.imo = dto.imo;
    if (dto.type !== undefined) data.type = dto.type;
    if (dto.presentPortId !== undefined) data.presentPortId = dto.presentPortId;
    if (dto.destinationPortId !== undefined) {
      data.destinationPortId = dto.destinationPortId;
    }
    if (dto.departureDate !== undefined) data.departureDate = dto.departureDate;
    if (dto.availableSpace !== undefined)
      data.availableSpace = dto.availableSpace;
    if (dto.price !== undefined) data.price = dto.price;
    if (dto.status !== undefined) data.status = dto.status;

    // A listing leaving OPEN cancels its auction work, in one transaction.
    const leavingOpen =
      dto.status !== undefined &&
      dto.status !== ShipStatus.OPEN &&
      ship.status === ShipStatus.OPEN;

    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.ship.update({
        where: { id },
        data,
        include: shipDetailInclude,
      });
      if (leavingOpen) {
        await this.auctions.cancelForListing(tx, 'ship', id);
      }
      return updated;
    });

    return this.toResponse(updated, true);
  }

  async cancel(id: string, userId: string) {
    const ship = await this.prisma.ship.findUnique({ where: { id } });
    if (!ship) throw new NotFoundException('Ship not found');
    if (ship.ownerId !== userId) {
      throw new ForbiddenException('You do not own this ship');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.ship.update({
        where: { id },
        data: { status: ShipStatus.CANCELLED },
        include: shipDetailInclude,
      });
      await this.auctions.cancelForListing(tx, 'ship', id);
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

  /** Keeps the listing physically coherent: capacity cannot exceed DWT. */
  private assertSpaceWithinDeadweight(
    availableSpace: string,
    deadWeight: string,
  ) {
    if (
      new Prisma.Decimal(String(availableSpace)).gt(
        new Prisma.Decimal(String(deadWeight)),
      )
    ) {
      throw new BadRequestException(
        'availableSpace cannot be greater than deadWeight',
      );
    }
  }

  private toResponse(ship: ShipWithPorts | ShipDetail, includeOwner = false) {
    const { presentPort, destinationPort, owner, ...rest } = ship as ShipDetail;
    return {
      id: rest.id,
      ownerId: rest.ownerId,
      grossTonne: rest.grossTonne.toString(),
      deadWeight: rest.deadWeight.toString(),
      imo: rest.imo,
      type: rest.type,
      presentPort,
      destinationPort,
      departureDate: rest.departureDate,
      availableSpace: rest.availableSpace.toString(),
      price: rest.price?.toString() ?? null,
      status: rest.status,
      createdAt: rest.createdAt,
      updatedAt: rest.updatedAt,
      ...(includeOwner && owner ? { owner } : {}),
    };
  }
}
