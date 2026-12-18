import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import {
  AuctionStatus,
  BidStatus,
  CargoStatus,
  DealStatus,
  ShipStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service.js';
import {
  AuctionClosedEvent,
  AuctionEventsService,
  DealUpdatedEvent,
} from './auction-events.service.js';

const ACCEPT_WINDOW_MS = 48 * 3600 * 1000;
const DEFAULT_CLOSE_INTERVAL_MS = 30000;

@Injectable()
export class AuctionTransitionsService {
  private readonly logger = new Logger(AuctionTransitionsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: AuctionEventsService,
  ) {}

  async processDue(now: Date): Promise<void> {
    try {
      await this.closeDueAuctions(now);
    } finally {
      // A close failure must never suppress 48-hour auto-acceptance.
      await this.acceptDueDeals(now);
    }
  }

  @Interval(Number(process.env.CLOSE_INTERVAL_MS ?? DEFAULT_CLOSE_INTERVAL_MS))
  async runScheduledTransitions(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    await this.processDue(new Date());
  }

  private async closeDueAuctions(now: Date): Promise<void> {
    const due = await this.prisma.auction.findMany({
      where: { status: AuctionStatus.OPEN, endsAt: { lte: now } },
    });

    for (const auction of due) {
      try {
        const emitted = await this.prisma.$transaction(async (tx) => {
          // Serialize with bid mutations (place/update/withdraw) on this auction.
          await tx.$queryRaw`SELECT id FROM "Auction" WHERE id = ${auction.id} FOR UPDATE`;
          const winner = await tx.bid.findFirst({
            where: { auctionId: auction.id, status: BidStatus.ACTIVE },
            orderBy: [{ price: 'asc' }, { createdAt: 'asc' }],
            include: { bidder: { select: { username: true } } },
          });

          const claimed = await tx.auction.updateMany({
            where: { id: auction.id, status: AuctionStatus.OPEN },
            data: {
              status: winner ? AuctionStatus.CLOSED : AuctionStatus.CANCELLED,
              winnerBidId: winner?.id ?? null,
            },
          });
          if (claimed.count !== 1) return [];

          const closedEvent: AuctionClosedEvent = {
            type: 'auction.closed',
            auctionId: auction.id,
            status: winner ? 'CLOSED' : 'CANCELLED',
            winner: winner
              ? {
                  bidderId: winner.bidderId,
                  username: winner.bidder.username,
                  price: winner.price.toFixed(2),
                }
              : null,
          };

          if (!winner) return [closedEvent];

          // mirrored FK rule: exactly one listing is set, matching the auction
          const cargoId = auction.cargoId;
          const shipId = cargoId == null ? auction.shipId : null;

          let sellerId: string | null = null;
          if (cargoId != null) {
            const cargo = await tx.cargo.findUnique({
              where: { id: cargoId },
              select: { ownerId: true },
            });
            sellerId = cargo?.ownerId ?? null;
          } else if (shipId != null) {
            const ship = await tx.ship.findUnique({
              where: { id: shipId },
              select: { ownerId: true },
            });
            sellerId = ship?.ownerId ?? null;
          }
          if (sellerId == null || (cargoId == null && shipId == null)) {
            throw new Error(`auction ${auction.id} has no listing to sell`);
          }

          const acceptBy = new Date(now.getTime() + ACCEPT_WINDOW_MS);
          const deal = await tx.deal.create({
            data: {
              auctionId: auction.id,
              cargoId,
              shipId,
              buyerId: winner.bidderId,
              sellerId,
              price: winner.price,
              status: DealStatus.PROPOSED,
              acceptBy,
            },
          });

          const dealEvent: DealUpdatedEvent = {
            type: 'deal.updated',
            auctionId: auction.id,
            dealId: deal.id,
            status: DealStatus.PROPOSED,
            acceptBy: acceptBy.toISOString(),
          };

          return [closedEvent, dealEvent];
        });

        for (const event of emitted) this.events.emit(event);
      } catch (error) {
        this.logger.error(
          `Failed to close auction ${auction.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }

  private async acceptDueDeals(now: Date): Promise<void> {
    const due = await this.prisma.deal.findMany({
      where: { status: DealStatus.PROPOSED, acceptBy: { lte: now } },
    });

    for (const deal of due) {
      try {
        const accepted = await this.prisma.$transaction(async (tx) => {
          const claimed = await tx.deal.updateMany({
            where: { id: deal.id, status: DealStatus.PROPOSED },
            data: { status: DealStatus.ACCEPTED },
          });
          if (claimed.count !== 1) return false;

          let listingClosed = false;
          if (deal.cargoId != null) {
            const updated = await tx.cargo.updateMany({
              where: { id: deal.cargoId, status: CargoStatus.OPEN },
              data: { status: CargoStatus.CLOSED },
            });
            listingClosed = updated.count === 1;
          } else if (deal.shipId != null) {
            const updated = await tx.ship.updateMany({
              where: { id: deal.shipId, status: ShipStatus.OPEN },
              data: { status: CargoStatus.CLOSED },
            });
            listingClosed = updated.count === 1;
          }

          // Owner may have cancelled the listing while this deal was due.
          // Do not resurrect a cancelled listing or leave an accepted deal behind.
          if (!listingClosed) {
            await tx.deal.updateMany({
              where: { id: deal.id, status: DealStatus.ACCEPTED },
              data: { status: DealStatus.CANCELLED },
            });
            return false;
          }

          return true;
        });

        if (!accepted) continue;

        const event: DealUpdatedEvent = {
          type: 'deal.updated',
          auctionId: deal.auctionId,
          dealId: deal.id,
          status: DealStatus.ACCEPTED,
        };
        this.events.emit(event);
      } catch (error) {
        this.logger.error(
          `Failed to accept deal ${deal.id}`,
          error instanceof Error ? error.stack : String(error),
        );
      }
    }
  }
}
