import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  Auction,
  AuctionStatus,
  Bid,
  BidStatus,
  DealStatus,
  Prisma,
  Role,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionEventsService } from '../auctions/auction-events.service.js';
import { AuctionKind, BidView } from '../auctions/auctions.service.js';
import { PlaceBidDto } from './dto/place-bid.dto.js';
import { UpdateBidDto } from './dto/update-bid.dto.js';

/** Authenticated caller placing or editing a bid. */
export type BidActor = { id: string; role: string };

/** Summary of the listing a bid sits on. */
export type BidListingSummary = {
  id: string;
  kind: AuctionKind;
  from: string | null;
  to: string | null;
  date: string;
};

/** A bid in `GET /bids/mine`, with listing summary and deal info. */
export type BidMineItem = BidView & {
  auctionId: string;
  listing: BidListingSummary;
  deal: { id: string; status: DealStatus } | null;
};

type AuctionWithListing = Auction & {
  cargo: { ownerId: string } | null;
  ship: { ownerId: string } | null;
};

const LISTING_INCLUDE = {
  cargo: { select: { ownerId: true } },
  ship: { select: { ownerId: true } },
} as const;

@Injectable()
export class BidsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly events: AuctionEventsService,
  ) {}

  /** Place a bid; one per bidder per auction, upserted back to ACTIVE. */
  async place(
    actor: BidActor,
    auctionId: string,
    dto: PlaceBidDto,
  ): Promise<BidView> {
    const auction = await this.prisma.auction.findUnique({
      where: { id: auctionId },
      include: LISTING_INCLUDE,
    });
    if (!auction) throw new NotFoundException('Auction not found');
    this.assertBiddable(auction);
    this.assertBidder(auction, actor);

    const bid = await this.prisma.bid.upsert({
      where: { auctionId_bidderId: { auctionId, bidderId: actor.id } },
      create: {
        auctionId,
        bidderId: actor.id,
        price: dto.price,
        note: dto.note ?? null,
        status: BidStatus.ACTIVE,
      },
      update: {
        price: dto.price,
        note: dto.note ?? null,
        status: BidStatus.ACTIVE,
      },
    });

    await this.emitCount(auctionId);
    return toBidView(bid);
  }

  /** Edit own bid; auction must still be open. */
  async update(
    actor: BidActor,
    bidId: string,
    dto: UpdateBidDto,
  ): Promise<BidView> {
    const bid = await this.findOwnOpenBid(actor, bidId);

    if (dto.price == null && dto.note == null) {
      throw new BadRequestException('No bid fields to update');
    }

    const data: Prisma.BidUpdateInput = {};
    if (dto.price != null) data.price = dto.price;
    if (dto.note != null) data.note = dto.note;

    const updated = await this.prisma.bid.update({
      where: { id: bid.id },
      data,
    });

    await this.emitCount(bid.auctionId);
    return toBidView(updated);
  }

  /** Withdraw own bid; auction must still be open. */
  async withdraw(actor: BidActor, bidId: string): Promise<BidView> {
    const bid = await this.findOwnOpenBid(actor, bidId);

    const updated = await this.prisma.bid.update({
      where: { id: bid.id },
      data: { status: BidStatus.WITHDRAWN },
    });

    await this.emitCount(bid.auctionId);
    return toBidView(updated);
  }

  /** The caller's own bids across both auction kinds, newest first. */
  async mine(bidderId: string): Promise<BidMineItem[]> {
    const bids = await this.prisma.bid.findMany({
      where: { bidderId },
      orderBy: { createdAt: 'desc' },
      include: {
        auction: {
          include: {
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
            deal: { select: { id: true, status: true } },
          },
        },
      },
    });

    return bids.map((bid) => {
      const { auction } = bid;
      const listing = toListingSummary(auction);
      return {
        ...toBidView(bid),
        auctionId: bid.auctionId,
        listing,
        deal: auction.deal
          ? { id: auction.deal.id, status: auction.deal.status }
          : null,
      };
    });
  }

  private async findOwnOpenBid(
    actor: BidActor,
    bidId: string,
  ): Promise<Bid & { auction: AuctionWithListing }> {
    const bid = await this.prisma.bid.findUnique({
      where: { id: bidId },
      include: { auction: { include: LISTING_INCLUDE } },
    });
    if (!bid) throw new NotFoundException('Bid not found');
    if (bid.bidderId !== actor.id) {
      throw new ForbiddenException('Only the bidder can modify this bid');
    }
    this.assertBiddable(bid.auction);
    return bid;
  }

  /** Auction must be OPEN and not past its end. */
  private assertBiddable(auction: Pick<Auction, 'status' | 'endsAt'>): void {
    if (auction.status !== AuctionStatus.OPEN) {
      throw new BadRequestException('Auction is not open');
    }
    if (auction.endsAt.getTime() <= Date.now()) {
      throw new BadRequestException('Auction has ended');
    }
  }

  /** Only the opposite role may bid; never the listing owner; never a broker. */
  private assertBidder(auction: AuctionWithListing, actor: BidActor): void {
    const kind: AuctionKind = auction.cargoId != null ? 'cargo' : 'ship';
    const requiredRole = kind === 'cargo' ? Role.SHIP_OWNER : Role.CARGO_OWNER;
    if (actor.role !== requiredRole) {
      throw new ForbiddenException(
        `Only ${requiredRole} may bid on ${kind} auctions`,
      );
    }
    const listingOwnerId = auction.cargo?.ownerId ?? auction.ship?.ownerId;
    if (listingOwnerId != null && actor.id === listingOwnerId) {
      throw new ForbiddenException('Listing owner cannot bid');
    }
  }

  /** bid.count carries a count only — never amounts. */
  private async emitCount(auctionId: string): Promise<void> {
    const bidCount = await this.prisma.bid.count({
      where: { auctionId, status: BidStatus.ACTIVE },
    });
    this.events.emit({ type: 'bid.count', auctionId, bidCount });
  }
}

function toBidView(bid: Bid): BidView {
  return {
    id: bid.id,
    bidderId: bid.bidderId,
    price: bid.price.toFixed(2),
    note: bid.note,
    status: bid.status,
    createdAt: bid.createdAt.toISOString(),
  };
}

function toListingSummary(auction: {
  cargoId: string | null;
  shipId: string | null;
  cargo: {
    id: string;
    arrivalDate: Date;
    presentPort: { name: string } | null;
    destinationPort: { name: string } | null;
  } | null;
  ship: {
    id: string;
    departureDate: Date;
    presentPort: { name: string } | null;
    destinationPort: { name: string } | null;
  } | null;
}): BidListingSummary {
  if (auction.cargo) {
    return {
      id: auction.cargo.id,
      kind: 'cargo',
      from: auction.cargo.presentPort?.name ?? null,
      to: auction.cargo.destinationPort?.name ?? null,
      date: auction.cargo.arrivalDate.toISOString(),
    };
  }
  if (auction.ship) {
    return {
      id: auction.ship.id,
      kind: 'ship',
      from: auction.ship.presentPort?.name ?? null,
      to: auction.ship.destinationPort?.name ?? null,
      date: auction.ship.departureDate.toISOString(),
    };
  }
  throw new Error(`auction has no listing`);
}
