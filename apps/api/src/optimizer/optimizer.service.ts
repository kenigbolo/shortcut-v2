import { Injectable, NotFoundException } from '@nestjs/common';
import { CargoStatus, Prisma, Role, ShipStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { OptimizerClient } from './optimizer.client.js';
import type {
  CargoInput,
  ScoreResult,
  ScoreView,
  ShipInput,
} from './optimizer.types.js';

const portWithCoords = {
  id: true,
  name: true,
  country: true,
  lat: true,
  lon: true,
} satisfies Prisma.PortSelect;

const cargoCandidateInclude = {
  presentPort: { select: portWithCoords },
  destinationPort: { select: portWithCoords },
} satisfies Prisma.CargoInclude;

const shipCandidateInclude = {
  presentPort: { select: portWithCoords },
  destinationPort: { select: portWithCoords },
} satisfies Prisma.ShipInclude;

type CargoCandidate = Prisma.CargoGetPayload<{
  include: typeof cargoCandidateInclude;
}>;
type ShipCandidate = Prisma.ShipGetPayload<{
  include: typeof shipCandidateInclude;
}>;

type CargoSummary = ReturnType<OptimizerService['toCargoSummary']>;
type ShipSummary = ReturnType<OptimizerService['toShipSummary']>;

export type CargoMatchItem = { ship: ShipSummary; score: ScoreView | null };
export type ShipMatchItem = { cargo: CargoSummary; score: ScoreView | null };

@Injectable()
export class OptimizerService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly client: OptimizerClient,
  ) {}

  async getCargoMatches(
    cargoId: string,
    opts?: { refresh?: boolean; userId?: string; role?: string },
  ): Promise<CargoMatchItem[]> {
    const cargo = await this.prisma.cargo.findUnique({
      where: { id: cargoId },
      include: cargoCandidateInclude,
    });
    if (!cargo) throw new NotFoundException('Cargo not found');

    const isOwner = opts?.userId !== undefined && cargo.ownerId === opts.userId;
    const isAdmin = opts?.role === Role.ADMIN;
    if (cargo.status !== CargoStatus.OPEN && !isOwner && !isAdmin) {
      // Hide non-OPEN listings from everyone except their owner/admin.
      throw new NotFoundException('Cargo not found');
    }

    const candidates = await this.prisma.ship.findMany({
      where: { status: ShipStatus.OPEN },
      include: shipCandidateInclude,
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    if (candidates.length === 0) return [];

    const stored = await this.prisma.matchScore.findMany({
      where: {
        cargoId: cargo.id,
        shipId: { in: candidates.map((s) => s.id) },
      },
    });
    const storedByShip = new Map(stored.map((s) => [s.shipId, s]));

    const needsScore =
      opts?.refresh === true || candidates.some((s) => !storedByShip.has(s.id));

    let rankedShipIds: string[] | null = null;

    if (needsScore) {
      let results: ScoreResult[] | null = null;
      try {
        results = await this.client.scoreBatch({
          kind: 'cargo',
          listing: this.toCargoInput(cargo),
          candidates: candidates.map((s) => this.toShipInput(s)),
        });
      } catch {
        // Optimizer unavailable/timeout: fall back to stored/null scores.
      }

      if (results) {
        const now = new Date();
        for (const r of results) {
          const data = this.fromResult(r, now);
          await this.prisma.matchScore.upsert({
            where: { cargoId_shipId: { cargoId: r.cargoId, shipId: r.shipId } },
            create: { cargoId: r.cargoId, shipId: r.shipId, ...data },
            update: data,
          });
          storedByShip.set(r.shipId, {
            ...(storedByShip.get(r.shipId) ?? {
              id: '',
              cargoId: r.cargoId,
              shipId: r.shipId,
              createdAt: now,
            }),
            ...data,
            cargoId: r.cargoId,
            shipId: r.shipId,
          } as any);
        }
        rankedShipIds = results.map((r) => r.shipId);
      }
    }

    const items: CargoMatchItem[] = candidates.map((ship) => ({
      ship: this.toShipSummary(ship),
      score: this.toScoreView(storedByShip.get(ship.id)),
    }));

    return this.rankItems(
      items,
      rankedShipIds,
      (item) => item.ship.id,
      (item) => item.score,
    );
  }

  async getShipMatches(
    shipId: string,
    opts?: { refresh?: boolean; userId?: string; role?: string },
  ): Promise<ShipMatchItem[]> {
    const ship = await this.prisma.ship.findUnique({
      where: { id: shipId },
      include: shipCandidateInclude,
    });
    if (!ship) throw new NotFoundException('Ship not found');

    const isOwner = opts?.userId !== undefined && ship.ownerId === opts.userId;
    const isAdmin = opts?.role === Role.ADMIN;
    if (ship.status !== ShipStatus.OPEN && !isOwner && !isAdmin) {
      // Hide non-OPEN listings from everyone except their owner/admin.
      throw new NotFoundException('Ship not found');
    }

    const candidates = await this.prisma.cargo.findMany({
      where: { status: CargoStatus.OPEN },
      include: cargoCandidateInclude,
      orderBy: { createdAt: 'desc' },
      take: 20,
    });

    if (candidates.length === 0) return [];

    const stored = await this.prisma.matchScore.findMany({
      where: {
        shipId: ship.id,
        cargoId: { in: candidates.map((c) => c.id) },
      },
    });
    const storedByCargo = new Map(stored.map((s) => [s.cargoId, s]));

    const needsScore =
      opts?.refresh === true || candidates.some((c) => !storedByCargo.has(c.id));

    let rankedCargoIds: string[] | null = null;

    if (needsScore) {
      let results: ScoreResult[] | null = null;
      try {
        results = await this.client.scoreBatch({
          kind: 'ship',
          listing: this.toShipInput(ship),
          candidates: candidates.map((c) => this.toCargoInput(c)),
        });
      } catch {
        // Optimizer unavailable/timeout: fall back to stored/null scores.
      }

      if (results) {
        const now = new Date();
        for (const r of results) {
          const data = this.fromResult(r, now);
          await this.prisma.matchScore.upsert({
            where: { cargoId_shipId: { cargoId: r.cargoId, shipId: r.shipId } },
            create: { cargoId: r.cargoId, shipId: r.shipId, ...data },
            update: data,
          });
          storedByCargo.set(r.cargoId, {
            ...(storedByCargo.get(r.cargoId) ?? {
              id: '',
              cargoId: r.cargoId,
              shipId: r.shipId,
              createdAt: now,
            }),
            ...data,
            cargoId: r.cargoId,
            shipId: r.shipId,
          } as any);
        }
        rankedCargoIds = results.map((r) => r.cargoId);
      }
    }

    const items: ShipMatchItem[] = candidates.map((cargo) => ({
      cargo: this.toCargoSummary(cargo),
      score: this.toScoreView(storedByCargo.get(cargo.id)),
    }));

    return this.rankItems(
      items,
      rankedCargoIds,
      (item) => item.cargo.id,
      (item) => item.score,
    );
  }

  private toCargoInput(cargo: CargoCandidate): CargoInput {
    return {
      id: cargo.id,
      weight: Number(cargo.weight),
      volume: cargo.volume === null ? null : Number(cargo.volume),
      presentPort: {
        name: cargo.presentPort.name,
        lat: cargo.presentPort.lat,
        lon: cargo.presentPort.lon,
      },
      destinationPort: {
        name: cargo.destinationPort.name,
        lat: cargo.destinationPort.lat,
        lon: cargo.destinationPort.lon,
      },
      arrivalDate: cargo.arrivalDate.toISOString(),
    };
  }

  private toShipInput(ship: ShipCandidate): ShipInput {
    return {
      id: ship.id,
      availableSpace: Number(ship.availableSpace),
      deadWeight: Number(ship.deadWeight),
      presentPort: {
        name: ship.presentPort.name,
        lat: ship.presentPort.lat,
        lon: ship.presentPort.lon,
      },
      destinationPort: ship.destinationPort
        ? {
            name: ship.destinationPort.name,
            lat: ship.destinationPort.lat,
            lon: ship.destinationPort.lon,
          }
        : null,
      departureDate: ship.departureDate.toISOString(),
    };
  }

  private fromResult(result: ScoreResult, computedAt: Date) {
    return {
      utilizationPct: result.utilizationPct,
      ballastAvoided: result.ballastNm,
      co2KgPerTonneMile: result.co2KgPerTonneMile,
      suggestedSpeedKnots: result.suggestedSpeedKnots,
      confidence: result.confidence,
      explanation: result.explanation,
      computedAt,
    };
  }

  private toScoreView(score: {
    utilizationPct: number | null;
    ballastAvoided: number | null;
    co2KgPerTonneMile: number | null;
    suggestedSpeedKnots: number | null;
    confidence: number | null;
    explanation: string | null;
    computedAt: Date | null;
  } | undefined): ScoreView | null {
    if (!score) return null;
    // A row with no computed score is treated as pending.
    if (score.computedAt === null && score.utilizationPct === null) return null;
    return {
      utilizationPct: score.utilizationPct,
      ballastNm: score.ballastAvoided,
      co2KgPerTonneMile: score.co2KgPerTonneMile,
      suggestedSpeedKnots: score.suggestedSpeedKnots,
      confidence: score.confidence,
      explanation: score.explanation,
      computedAt: score.computedAt,
    };
  }

  private rankItems<T>(
    items: T[],
    rankedIds: string[] | null,
    idOf: (item: T) => string,
    scoreOf: (item: T) => ScoreView | null,
  ): T[] {
    if (rankedIds && rankedIds.length > 0) {
      const index = new Map(rankedIds.map((id, i) => [id, i]));
      return [...items].sort((a, b) => {
        const ia = index.get(idOf(a));
        const ib = index.get(idOf(b));
        if (ia !== undefined && ib !== undefined) return ia - ib;
        if (ia !== undefined) return -1;
        if (ib !== undefined) return 1;
        return this.compareScore(scoreOf(b), scoreOf(a));
      });
    }
    return [...items].sort((a, b) => this.compareScore(scoreOf(b), scoreOf(a)));
  }

  private compareScore(a: ScoreView | null, b: ScoreView | null): number {
    const au = a?.utilizationPct ?? -1;
    const bu = b?.utilizationPct ?? -1;
    if (au !== bu) return au - bu;
    return 0;
  }

  private toShipSummary(ship: ShipCandidate) {
    return {
      id: ship.id,
      ownerId: ship.ownerId,
      grossTonne: ship.grossTonne.toString(),
      deadWeight: ship.deadWeight.toString(),
      imo: ship.imo,
      type: ship.type,
      presentPort: this.portSummary(ship.presentPort),
      destinationPort: ship.destinationPort
        ? this.portSummary(ship.destinationPort)
        : null,
      departureDate: ship.departureDate,
      availableSpace: ship.availableSpace.toString(),
      price: ship.price?.toString() ?? null,
      status: ship.status,
      createdAt: ship.createdAt,
      updatedAt: ship.updatedAt,
    };
  }

  private toCargoSummary(cargo: CargoCandidate) {
    return {
      id: cargo.id,
      ownerId: cargo.ownerId,
      weight: cargo.weight.toString(),
      volume: cargo.volume?.toString() ?? null,
      density: cargo.density?.toString() ?? null,
      type: cargo.type,
      presentPort: this.portSummary(cargo.presentPort),
      destinationPort: this.portSummary(cargo.destinationPort),
      arrivalDate: cargo.arrivalDate,
      status: cargo.status,
      description: cargo.description,
      createdAt: cargo.createdAt,
      updatedAt: cargo.updatedAt,
    };
  }

  private portSummary(port: { id: string; name: string; country: string }) {
    return { id: port.id, name: port.name, country: port.country };
  }
}
