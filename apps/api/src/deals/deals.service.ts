import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AuctionStatus,
  BidStatus,
  CargoStatus,
  Deal,
  DealStatus,
  Prisma,
  Rating,
  ShipStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AuctionEventsService,
  DealUpdatedEvent,
} from '../auctions/auction-events.service.js';
import {
  AuctionKind,
  AuctionsService,
} from '../auctions/auctions.service.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NEW_ROUND_MS = 7 * DAY_MS;

/** Summary of the listing a deal sits on. */
export type DealListingSummary = {
  id: string;
  kind: AuctionKind;
  from: string | null;
  to: string | null;
  date: string;
};

export type RatingView = {
  id: string;
  dealId: string;
  raterId: string;
  rateeId: string;
  score: number;
  comment: string | null;
  createdAt: string;
};

/** Public view of a deal: Prisma fields as strings/ISO dates + listing. */
export type DealView = {
  id: string;
  auctionId: string;
  cargoId: string | null;
  shipId: string | null;
  buyerId: string;
  sellerId: string;
  price: string;
  status: DealStatus;
  rejectReason: string | null;
  acceptBy: string;
  completedAt: string | null;
  createdAt: string;
  updatedAt: string;
  listing: DealListingSummary;
  myRating: RatingView | null;
  canRate: boolean;
};

const DEAL_INCLUDE = {
  cargo: {
    include: {
      presentPort: { select: { name: true } },
      destinationPort: { select: { name: true } },
    },
  },
  ship: {
    include: {
      presentPort: { select: { name: true } },
      destinationPort: { select: { name: true } },
    },
  },
  ratings: true,
} as const;

type DealWithListing = Prisma.DealGetPayload<{ include: typeof DEAL_INCLUDE }>;

@Injectable()
export class DealsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: AuctionEventsService,
    private readonly auctions: AuctionsService,
  ) {}

  /** The caller's deals as seller or buyer, newest first. */
  async listForParticipant(userId: string): Promise<DealView[]> {
    const deals = await this.prisma.deal.findMany({
      where: {
        OR: [{ sellerId: userId }, { buyerId: userId }],
      },
      include: DEAL_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return deals.map((deal) => toDealView(deal, userId));
  }

  /** One deal; 404 for anyone who is not a participant. */
  async get(id: string, userId: string): Promise<DealView> {
    const deal = await this.prisma.deal.findUnique({
      where: { id },
      include: DEAL_INCLUDE,
    });
    assertParticipant(deal, userId);
    return toDealView(deal, userId);
  }

  /**
   * Seller rejects a PROPOSED deal. One transaction: deal CANCELLED with
   * `rejectReason`, old auction CANCELLED, active bids EXPIRED, and a NEW
   * OPEN auction round for the same listing with endsAt = now + 7 days.
   */
  async reject(id: string, userId: string, reason: string): Promise<DealView> {
    assertReason(reason);
    const now = new Date();
    const { view, event } = await this.prisma.$transaction(async (tx) => {
      const deal = await tx.deal.findUnique({
        where: { id },
        include: { auction: true },
      });
      assertParticipant(deal, userId);
      if (deal.sellerId !== userId) {
        throw new ForbiddenException('Only the seller can reject a deal');
      }
      if (deal.status !== DealStatus.PROPOSED) {
        throw new BadRequestException('Only a PROPOSED deal can be rejected');
      }

      const claimed = await tx.deal.updateMany({
        where: { id: deal.id, status: DealStatus.PROPOSED },
        data: { status: DealStatus.CANCELLED, rejectReason: reason },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Only a PROPOSED deal can be rejected');
      }

      // cancel the old auction round...
      await tx.auction.updateMany({
        where: { id: deal.auctionId },
        data: { status: AuctionStatus.CANCELLED },
      });
      // ...and its active bids
      await tx.bid.updateMany({
        where: { auctionId: deal.auctionId, status: BidStatus.ACTIVE },
        data: { status: BidStatus.EXPIRED },
      });

      // ...then open a fresh round for the same listing; mirrored FK rule:
      // exactly one listing is set, matching the old auction
      const auction = deal.auction;
      const cargoId = auction.cargoId;
      const shipId = cargoId == null ? auction.shipId : null;
      if (cargoId == null && shipId == null) {
        throw new Error(`auction ${auction.id} has no listing to reopen`);
      }
      await tx.auction.create({
        data: {
          cargoId,
          shipId,
          status: AuctionStatus.OPEN,
          endsAt: new Date(now.getTime() + NEW_ROUND_MS),
        },
      });

      const event: DealUpdatedEvent = {
        type: 'deal.updated',
        auctionId: deal.auctionId,
        dealId: deal.id,
        status: DealStatus.CANCELLED,
      };
      return { view: await loadView(tx, deal.id, userId), event };
    });

    this.events.emit(event);
    return view;
  }

  /** Either participant marks an ACCEPTED deal COMPLETED. */
  async complete(id: string, userId: string): Promise<DealView> {
    const { view, event } = await this.prisma.$transaction(async (tx) => {
      const deal = await tx.deal.findUnique({ where: { id } });
      assertParticipant(deal, userId);
      if (deal.status !== DealStatus.ACCEPTED) {
        throw new BadRequestException('Only an ACCEPTED deal can be completed');
      }

      const claimed = await tx.deal.updateMany({
        where: { id: deal.id, status: DealStatus.ACCEPTED },
        data: { status: DealStatus.COMPLETED, completedAt: new Date() },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException('Only an ACCEPTED deal can be completed');
      }

      const event: DealUpdatedEvent = {
        type: 'deal.updated',
        auctionId: deal.auctionId,
        dealId: deal.id,
        status: DealStatus.COMPLETED,
      };
      return { view: await loadView(tx, deal.id, userId), event };
    });

    this.events.emit(event);
    return view;
  }

  /**
   * Either participant cancels a PROPOSED or ACCEPTED deal. Sets CANCELLED
   * with reason and the listing CLOSED; never reopens bidding. An already
   * CANCELLED deal is returned unchanged (idempotent retry).
   */
  async cancel(id: string, userId: string, reason: string): Promise<DealView> {
    assertReason(reason);
    const { view, event } = await this.prisma.$transaction(async (tx) => {
      const deal = await tx.deal.findUnique({ where: { id } });
      assertParticipant(deal, userId);
      if (deal.status === DealStatus.COMPLETED) {
        throw new BadRequestException('A COMPLETED deal cannot be cancelled');
      }
      if (deal.status === DealStatus.CANCELLED) {
        // Idempotent retry: a rejected deal already has a fresh auction round.
        // Re-running cleanup here would cancel that round and its new bid.
        return { view: await loadView(tx, deal.id, userId), event: null };
      }

      const claimed = await tx.deal.updateMany({
        where: {
          id: deal.id,
          status: { in: [DealStatus.PROPOSED, DealStatus.ACCEPTED] },
        },
        data: { status: DealStatus.CANCELLED, rejectReason: reason },
      });
      if (claimed.count !== 1) {
        throw new BadRequestException(
          'Only a PROPOSED or ACCEPTED deal can be cancelled',
        );
      }

      // listing is CLOSED; cascade cancels any open auction + active bids;
      // bidding is never reopened
      const kind: AuctionKind = deal.cargoId != null ? 'cargo' : 'ship';
      const listingId = (deal.cargoId ?? deal.shipId)!;
      if (deal.cargoId != null) {
        await tx.cargo.updateMany({
          where: { id: deal.cargoId },
          data: { status: CargoStatus.CLOSED },
        });
      } else if (deal.shipId != null) {
        await tx.ship.updateMany({
          where: { id: deal.shipId },
          data: { status: ShipStatus.CLOSED },
        });
      }
      await this.auctions.cancelForListing(tx, kind, listingId);

      const event: DealUpdatedEvent = {
        type: 'deal.updated',
        auctionId: deal.auctionId,
        dealId: deal.id,
        status: DealStatus.CANCELLED,
      };
      return { view: await loadView(tx, deal.id, userId), event };
    });

    if (event) this.events.emit(event);
    return view;
  }

  async createRating(
    dealId: string,
    raterId: string,
    dto: { score: number; comment?: string },
  ): Promise<DealView> {
    const deal = await this.prisma.deal.findUnique({ where: { id: dealId } });
    assertParticipant(deal, raterId);
    if (deal.status !== DealStatus.COMPLETED) {
      throw new BadRequestException('Only completed deals can be rated');
    }
    const rateeId = deal.buyerId === raterId ? deal.sellerId : deal.buyerId;
    try {
      await this.prisma.rating.create({
        data: {
          dealId,
          raterId,
          rateeId,
          score: dto.score,
          comment: dto.comment ?? null,
        },
      });
      const updated = await this.prisma.deal.findUnique({
        where: { id: dealId },
        include: DEAL_INCLUDE,
      });
      if (!updated) {
        throw new NotFoundException('Deal not found');
      }
      return toDealView(updated, raterId);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException('Deal already rated');
      }
      throw error;
    }
  }
}

function assertReason(reason: string): void {
  if (typeof reason !== 'string' || reason.trim() === '') {
    throw new BadRequestException('reason is required and non-empty');
  }
}

function assertParticipant(
  deal: Deal | null,
  userId: string,
): asserts deal is Deal {
  if (
    !deal ||
    (deal.sellerId !== userId && deal.buyerId !== userId)
  ) {
    // hide deals from anyone who is not a participant
    throw new NotFoundException('Deal not found');
  }
}

async function loadView(
  tx: Prisma.TransactionClient,
  id: string,
  viewerId: string,
): Promise<DealView> {
  const deal = await tx.deal.findUniqueOrThrow({
    where: { id },
    include: DEAL_INCLUDE,
  });
  return toDealView(deal, viewerId);
}

function toRatingView(rating: Rating): RatingView {
  return {
    id: rating.id,
    dealId: rating.dealId,
    raterId: rating.raterId,
    rateeId: rating.rateeId,
    score: rating.score,
    comment: rating.comment,
    createdAt: rating.createdAt.toISOString(),
  };
}

function toDealView(deal: DealWithListing, viewerId: string): DealView {
  const myRating =
    deal.ratings.find((rating) => rating.raterId === viewerId) ?? null;
  return {
    id: deal.id,
    auctionId: deal.auctionId,
    cargoId: deal.cargoId,
    shipId: deal.shipId,
    buyerId: deal.buyerId,
    sellerId: deal.sellerId,
    price: deal.price.toFixed(2),
    status: deal.status,
    rejectReason: deal.rejectReason,
    acceptBy: deal.acceptBy.toISOString(),
    completedAt: deal.completedAt ? deal.completedAt.toISOString() : null,
    createdAt: deal.createdAt.toISOString(),
    updatedAt: deal.updatedAt.toISOString(),
    listing: toListingSummary(deal),
    myRating: myRating ? toRatingView(myRating) : null,
    canRate: deal.status === DealStatus.COMPLETED && myRating === null,
  };
}

function toListingSummary(deal: DealWithListing): DealListingSummary {
  if (deal.cargo) {
    return {
      id: deal.cargo.id,
      kind: 'cargo',
      from: deal.cargo.presentPort?.name ?? null,
      to: deal.cargo.destinationPort?.name ?? null,
      date: deal.cargo.arrivalDate.toISOString(),
    };
  }
  if (deal.ship) {
    return {
      id: deal.ship.id,
      kind: 'ship',
      from: deal.ship.presentPort?.name ?? null,
      to: deal.ship.destinationPort?.name ?? null,
      date: deal.ship.departureDate.toISOString(),
    };
  }
  throw new Error(`deal ${deal.id} has no listing`);
}
