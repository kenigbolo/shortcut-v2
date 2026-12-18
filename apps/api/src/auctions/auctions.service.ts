import { Injectable, NotFoundException } from '@nestjs/common';
import { AuctionStatus, BidStatus, DealStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionWinner } from './auction-events.service.js';

/** Public, privacy-safe view of a bid. `price` is a string (Decimal). */
export type BidView = {
  id: string;
  bidderId: string;
  price: string;
  note: string | null;
  status: BidStatus;
  createdAt: string;
};

export type AuctionSummary = {
  id: string;
  status: AuctionStatus;
  endsAt: string;
  bidCount: number;
  winner: AuctionWinner | null;
  /** Only included for the listing owner. */
  bids?: BidView[];
  /** Only included when the viewer has a bid on this auction. */
  ownBid?: BidView | null;
};

type BidWithBidder = Prisma.BidGetPayload<{
  include: { bidder: { select: { username: true } } };
}>;

export type AuctionKind = 'cargo' | 'ship';

@Injectable()
export class AuctionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Full auction summary. Bid amounts are private unless viewer is owner/bidder. */
  async summary(
    id: string,
    viewer?: { id: string; role?: string },
  ): Promise<AuctionSummary> {
    const auction = await this.prisma.auction.findUnique({
      where: { id },
      include: {
        cargo: { select: { ownerId: true } },
        ship: { select: { ownerId: true } },
        bids: {
          include: { bidder: { select: { username: true } } },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!auction) throw new NotFoundException('Auction not found');

    const listingOwnerId = auction.cargo?.ownerId ?? auction.ship?.ownerId ?? null;
    const viewerId = viewer?.id ?? null;

    const summary: AuctionSummary = {
      id: auction.id,
      status: auction.status,
      endsAt: auction.endsAt.toISOString(),
      bidCount: auction.bids.filter((b) => b.status === BidStatus.ACTIVE)
        .length,
      winner: this.toWinner(auction.status, auction.winnerBidId, auction.bids),
    };

    if (viewerId !== null && viewerId === listingOwnerId) {
      summary.bids = auction.bids.map(toBidView);
    }

    if (viewerId !== null) {
      const own = auction.bids.find((b) => b.bidderId === viewerId);
      if (own) summary.ownBid = toBidView(own);
    }

    return summary;
  }

  /** Summary for a listing, or null when the listing has no auction row. */
  async summaryForListing(
    kind: AuctionKind,
    listingId: string,
    viewerId?: string,
  ): Promise<AuctionSummary | null> {
    const auction = await this.prisma.auction.findFirst({
      where:
        kind === 'cargo' ? { cargoId: listingId } : { shipId: listingId },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (!auction) return null;
    return this.summary(
      auction.id,
      viewerId !== undefined ? { id: viewerId } : undefined,
    );
  }

  /**
   * Cleanup when a listing stops being OPEN, inside the caller's transaction:
   * OPEN auctions -> CANCELLED, PROPOSED deals -> CANCELLED, ACTIVE bids -> EXPIRED.
   */
  async cancelForListing(
    tx: Prisma.TransactionClient,
    kind: AuctionKind,
    listingId: string,
  ): Promise<void> {
    const listingFilter =
      kind === 'cargo' ? { cargoId: listingId } : { shipId: listingId };

    const auctions = await tx.auction.findMany({
      where: listingFilter,
      select: { id: true },
    });
    const auctionIds = auctions.map((a) => a.id);

    await tx.auction.updateMany({
      where: { ...listingFilter, status: AuctionStatus.OPEN },
      data: { status: AuctionStatus.CANCELLED },
    });

    await tx.deal.updateMany({
      where: {
        ...listingFilter,
        status: { in: [DealStatus.PROPOSED, DealStatus.ACCEPTED] },
      },
      data: { status: DealStatus.CANCELLED },
    });

    if (auctionIds.length > 0) {
      await tx.bid.updateMany({
        where: { auctionId: { in: auctionIds }, status: BidStatus.ACTIVE },
        data: { status: BidStatus.EXPIRED },
      });
    }
  }

  private toWinner(
    status: AuctionStatus,
    winnerBidId: string | null,
    bids: BidWithBidder[],
  ): AuctionWinner | null {
    if (status !== AuctionStatus.CLOSED || winnerBidId === null) return null;
    const winningBid = bids.find((b) => b.id === winnerBidId);
    if (!winningBid) return null;
    return {
      bidderId: winningBid.bidderId,
      username: winningBid.bidder.username,
      price: winningBid.price.toFixed(2),
    };
  }
}

function toBidView(bid: BidWithBidder): BidView {
  return {
    id: bid.id,
    bidderId: bid.bidderId,
    price: bid.price.toFixed(2),
    note: bid.note,
    status: bid.status,
    createdAt: bid.createdAt.toISOString(),
  };
}
