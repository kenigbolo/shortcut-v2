import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import {
  BidStatus,
  CargoStatus,
  CargoType,
  Role,
  ShipStatus,
  ShipType,
} from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seedPorts } from '../../prisma/seed.js';
import { AuctionTransitionsService } from './auction-transitions.service.js';
import {
  AuctionEvent,
  AuctionEventsService,
} from './auction-events.service.js';

const NOW = new Date('2026-06-01T12:00:00.000Z');
const ACCEPT_BY = new Date('2026-06-03T12:00:00.000Z'); // NOW + 48h
const PAST_ACCEPT_BY = new Date('2026-06-03T13:00:00.000Z'); // late catch-up
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

describe('AuctionTransitionsService (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transitions: AuctionTransitionsService;
  let events: AuctionEventsService;

  let portA: { id: string };
  let portB: { id: string };

  let userCounter = 0;

  async function createUser(role: Role, username?: string): Promise<string> {
    const n = ++userCounter;
    const user = await prisma.user.create({
      data: {
        email: `transitions-user-${n}@test.dev`,
        username: username ?? `transitions-user-${n}`,
        passwordHash: 'x',
        role,
      },
    });
    return user.id;
  }

  async function createCargo(ownerId: string): Promise<string> {
    const cargo = await prisma.cargo.create({
      data: {
        ownerId,
        weight: '100.000',
        type: CargoType.BULK,
        presentPortId: portA.id,
        destinationPortId: portB.id,
        arrivalDate: new Date(NOW.getTime() + 30 * DAY_MS),
        status: CargoStatus.OPEN,
      },
    });
    return cargo.id;
  }

  async function createShip(ownerId: string): Promise<string> {
    const ship = await prisma.ship.create({
      data: {
        ownerId,
        grossTonne: '1000.000',
        deadWeight: '2000.000',
        type: ShipType.BULK_CARRIER,
        presentPortId: portA.id,
        destinationPortId: portB.id,
        departureDate: new Date(NOW.getTime() + 30 * DAY_MS),
        availableSpace: '500.000',
        status: ShipStatus.OPEN,
      },
    });
    return ship.id;
  }

  async function createBid(
    auctionId: string,
    bidderId: string,
    price: string,
    opts: { createdAt?: Date; status?: BidStatus } = {},
  ): Promise<string> {
    const bid = await prisma.bid.create({
      data: {
        auctionId,
        bidderId,
        price,
        createdAt: opts.createdAt,
        status: opts.status ?? BidStatus.ACTIVE,
      },
    });
    return bid.id;
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    const cookieParser = (await import('cookie-parser')).default;
    app.use(cookieParser());
    const { ValidationPipe } = await import('@nestjs/common');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    transitions = app.get(AuctionTransitionsService);
    events = app.get(AuctionEventsService);

    // Start from a known state. Children first so RESTRICT port FKs are clear.
    await prisma.deal.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.matchScore.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await prisma.refreshToken.deleteMany();
    await prisma.cargoOwnerProfile.deleteMany();
    await prisma.shipOwnerProfile.deleteMany();
    await prisma.brokerProfile.deleteMany();
    await prisma.user.deleteMany();
    await prisma.port.deleteMany();
    await seedPorts(prisma);

    const ports = await prisma.port.findMany({
      orderBy: { name: 'asc' },
      take: 2,
    });
    portA = ports[0];
    portB = ports[1];
  });

  beforeEach(async () => {
    await prisma.deal.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
  });

  afterAll(async () => {
    await prisma.deal.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await app.close();
  });

  it('closes a due cargo auction, proposes a deal, and auto-accepts after 48h', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });
    const auctionId = auction.id;
    await createBid(auctionId, buyerId, '100.00');

    await transitions.processDue(NOW);

    const closed = await prisma.auction.findUnique({
      where: { id: auctionId },
    });
    expect(closed?.status).toBe('CLOSED');

    const deal = await prisma.deal.findUnique({ where: { auctionId } });
    expect(deal).toMatchObject({
      status: 'PROPOSED',
      price: expect.anything(),
      buyerId,
      sellerId,
    });
    expect(deal?.acceptBy.toISOString()).toBe('2026-06-03T12:00:00.000Z');
    // mirrored FK: cargo auction sets cargoId only
    expect(deal?.cargoId).toBe(cargoId);
    expect(deal?.shipId).toBeNull();
    expect(
      (await prisma.cargo.findUnique({ where: { id: cargoId } }))?.status,
    ).toBe('OPEN');

    await transitions.processDue(NOW);
    expect(await prisma.deal.count({ where: { auctionId } })).toBe(1); // idempotent

    await transitions.processDue(PAST_ACCEPT_BY); // late catch-up
    expect(
      (await prisma.deal.findUnique({ where: { auctionId } }))?.status,
    ).toBe('ACCEPTED');
    expect(
      (await prisma.cargo.findUnique({ where: { id: cargoId } }))?.status,
    ).toBe('CLOSED');
  });

  it('breaks price ties by earliest createdAt', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const earlierBidderId = await createUser(Role.SHIP_OWNER);
    const laterBidderId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });
    const earlierBidId = await createBid(
      auction.id,
      earlierBidderId,
      '100.00',
      {
        createdAt: new Date(NOW.getTime() - 2 * HOUR_MS),
      },
    );
    await createBid(auction.id, laterBidderId, '100.00', {
      createdAt: new Date(NOW.getTime() - HOUR_MS),
    });

    await transitions.processDue(NOW);

    const closed = await prisma.auction.findUnique({
      where: { id: auction.id },
    });
    expect(closed?.winnerBidId).toBe(earlierBidId);
    const deal = await prisma.deal.findUnique({
      where: { auctionId: auction.id },
    });
    expect(deal?.buyerId).toBe(earlierBidderId);
    expect(deal?.price.toString()).toBe('100');
  });

  it('picks the lowest ACTIVE bid, ignoring non-ACTIVE bids', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const activeBidderId = await createUser(Role.SHIP_OWNER);
    const withdrawnBidderId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });
    await createBid(auction.id, activeBidderId, '150.00');
    await createBid(auction.id, withdrawnBidderId, '10.00', {
      status: BidStatus.WITHDRAWN,
    });

    await transitions.processDue(NOW);

    const deal = await prisma.deal.findUnique({
      where: { auctionId: auction.id },
    });
    expect(deal?.buyerId).toBe(activeBidderId);
    expect(deal?.price.toString()).toBe('150');
  });

  it('cancels an auction with no ACTIVE bids and creates no deal', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const bidderId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });
    await createBid(auction.id, bidderId, '100.00', {
      status: BidStatus.WITHDRAWN,
    });

    await transitions.processDue(NOW);

    const closed = await prisma.auction.findUnique({
      where: { id: auction.id },
    });
    expect(closed?.status).toBe('CANCELLED');
    expect(closed?.winnerBidId).toBeNull();
    expect(await prisma.deal.count({ where: { auctionId: auction.id } })).toBe(
      0,
    );
    expect(
      (await prisma.cargo.findUnique({ where: { id: cargoId } }))?.status,
    ).toBe('OPEN');
  });

  it('still closes an auction whose endsAt is a week in the past', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - 7 * DAY_MS) },
    });
    await createBid(auction.id, buyerId, '100.00');

    await transitions.processDue(NOW);

    const closed = await prisma.auction.findUnique({
      where: { id: auction.id },
    });
    expect(closed?.status).toBe('CLOSED');
    expect(await prisma.deal.count({ where: { auctionId: auction.id } })).toBe(
      1,
    );
  });

  it('mirrors ship auctions to shipId only and closes the ship on acceptance', async () => {
    const sellerId = await createUser(Role.SHIP_OWNER);
    const buyerId = await createUser(Role.CARGO_OWNER);
    const shipId = await createShip(sellerId);

    const auction = await prisma.auction.create({
      data: { shipId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });
    await createBid(auction.id, buyerId, '500.00');

    await transitions.processDue(NOW);

    const deal = await prisma.deal.findUnique({
      where: { auctionId: auction.id },
    });
    expect(deal).toMatchObject({ status: 'PROPOSED', buyerId, sellerId });
    expect(deal?.shipId).toBe(shipId);
    expect(deal?.cargoId).toBeNull();
    expect(
      (await prisma.ship.findUnique({ where: { id: shipId } }))?.status,
    ).toBe('OPEN');

    await transitions.processDue(PAST_ACCEPT_BY);
    expect(
      (await prisma.deal.findUnique({ where: { auctionId: auction.id } }))
        ?.status,
    ).toBe('ACCEPTED');
    expect(
      (await prisma.ship.findUnique({ where: { id: shipId } }))?.status,
    ).toBe('CLOSED');
  });

  it('does not touch auctions that are not yet due', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() + HOUR_MS) },
    });
    await createBid(auction.id, buyerId, '100.00');

    await transitions.processDue(NOW);

    expect(
      (await prisma.auction.findUnique({ where: { id: auction.id } }))?.status,
    ).toBe('OPEN');
    expect(await prisma.deal.count({ where: { auctionId: auction.id } })).toBe(
      0,
    );
  });

  it('emits auction.closed and deal.updated events with the documented payloads', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER, 'shipowner');
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });
    await createBid(auction.id, buyerId, '100.00');

    const seen: AuctionEvent[] = [];
    const sub = events
      .stream(auction.id)
      .subscribe((message) => seen.push(message.data as AuctionEvent));

    await transitions.processDue(NOW);
    await transitions.processDue(PAST_ACCEPT_BY);

    const deal = await prisma.deal.findUnique({
      where: { auctionId: auction.id },
    });
    expect(seen).toEqual([
      {
        type: 'auction.closed',
        auctionId: auction.id,
        status: 'CLOSED',
        winner: { bidderId: buyerId, username: 'shipowner', price: '100.00' },
      },
      {
        type: 'deal.updated',
        auctionId: auction.id,
        dealId: deal?.id,
        status: 'PROPOSED',
        acceptBy: ACCEPT_BY.toISOString(),
      },
      {
        type: 'deal.updated',
        auctionId: auction.id,
        dealId: deal?.id,
        status: 'ACCEPTED',
      },
    ]);
    sub.unsubscribe();
  });

  it('emits auction.closed with winner null and no deal.updated when cancelled', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS) },
    });

    const seen: AuctionEvent[] = [];
    const sub = events
      .stream(auction.id)
      .subscribe((message) => seen.push(message.data as AuctionEvent));

    await transitions.processDue(NOW);

    expect(seen).toEqual([
      {
        type: 'auction.closed',
        auctionId: auction.id,
        status: 'CANCELLED',
        winner: null,
      },
    ]);
    sub.unsubscribe();
  });

  it('isolates a malformed due auction so other auctions and due deals still transition', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER);

    // Poison row first: no listing at all, but an ACTIVE bid forces the
    // transition to throw on the missing seller instead of cancelling it.
    const poison = await prisma.auction.create({
      data: {
        cargoId: null,
        shipId: null,
        endsAt: new Date(NOW.getTime() - HOUR_MS),
      },
    });
    await createBid(poison.id, buyerId, '90.00');

    const validCargoId = await createCargo(sellerId);
    const valid = await prisma.auction.create({
      data: {
        cargoId: validCargoId,
        endsAt: new Date(NOW.getTime() - HOUR_MS),
      },
    });
    const validBidId = await createBid(valid.id, buyerId, '100.00');

    // A separate deal already past its 48h acceptance deadline.
    const dealCargoId = await createCargo(sellerId);
    const dealAuction = await prisma.auction.create({
      data: {
        cargoId: dealCargoId,
        endsAt: new Date(NOW.getTime() + HOUR_MS),
      },
    });
    const dueDeal = await prisma.deal.create({
      data: {
        auctionId: dealAuction.id,
        cargoId: dealCargoId,
        buyerId,
        sellerId,
        price: '75.00',
        status: 'PROPOSED',
        acceptBy: new Date(NOW.getTime() - HOUR_MS),
      },
    });

    const validEvents: AuctionEvent[] = [];
    const poisonEvents: AuctionEvent[] = [];
    const dealEvents: AuctionEvent[] = [];
    const subValid = events
      .stream(valid.id)
      .subscribe((message) => validEvents.push(message.data as AuctionEvent));
    const subPoison = events
      .stream(poison.id)
      .subscribe((message) => poisonEvents.push(message.data as AuctionEvent));
    const subDeal = events
      .stream(dealAuction.id)
      .subscribe((message) => dealEvents.push(message.data as AuctionEvent));

    await transitions.processDue(NOW);

    // The valid auction still closed with the right winner.
    const closed = await prisma.auction.findUnique({ where: { id: valid.id } });
    expect(closed?.status).toBe('CLOSED');
    expect(closed?.winnerBidId).toBe(validBidId);
    const proposed = await prisma.deal.findUnique({
      where: { auctionId: valid.id },
    });
    expect(proposed).toMatchObject({
      status: 'PROPOSED',
      buyerId,
      sellerId,
      cargoId: validCargoId,
      acceptBy: new Date('2026-06-03T12:00:00.000Z'),
    });

    // The due deal was still auto-accepted, closing its listing.
    expect(
      (await prisma.deal.findUnique({ where: { id: dueDeal.id } }))?.status,
    ).toBe('ACCEPTED');
    expect(
      (await prisma.cargo.findUnique({ where: { id: dealCargoId } }))?.status,
    ).toBe('CLOSED');

    // The malformed row remains due and blocked, but emitted nothing.
    expect(
      (await prisma.auction.findUnique({ where: { id: poison.id } }))?.status,
    ).toBe('OPEN');
    expect(await prisma.deal.count({ where: { auctionId: poison.id } })).toBe(
      0,
    );
    expect(poisonEvents).toEqual([]);
    expect(validEvents).toHaveLength(2);
    expect(dealEvents).toHaveLength(1);

    const beforeRepeat = {
      valid: [...validEvents],
      poison: [...poisonEvents],
      deal: [...dealEvents],
    };

    await transitions.processDue(NOW); // idempotent with the poison row still present

    expect(
      (await prisma.auction.findUnique({ where: { id: poison.id } }))?.status,
    ).toBe('OPEN');
    expect(await prisma.deal.count()).toBe(2); // proposed + accepted, no duplicates
    expect(await prisma.deal.count({ where: { auctionId: poison.id } })).toBe(
      0,
    );
    expect({
      valid: validEvents,
      poison: poisonEvents,
      deal: dealEvents,
    }).toEqual(beforeRepeat);

    subValid.unsubscribe();
    subPoison.unsubscribe();
    subDeal.unsubscribe();
  });

  it('does not auto-accept a due deal when the listing is already cancelled', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(NOW.getTime() - HOUR_MS), status: 'CLOSED' },
    });
    const bidId = await createBid(auction.id, buyerId, '100.00');
    const deal = await prisma.deal.create({
      data: {
        auctionId: auction.id,
        cargoId,
        buyerId,
        sellerId,
        status: 'PROPOSED',
        acceptBy: new Date(NOW.getTime() - 1),
        price: '100.00',
      },
    });
    // Simulate owner cancellation racing with auto-accept.
    await prisma.cargo.update({
      where: { id: cargoId },
      data: { status: CargoStatus.CANCELLED },
    });

    await transitions.processDue(NOW);

    const storedDeal = await prisma.deal.findUnique({ where: { id: deal.id } });
    const storedCargo = await prisma.cargo.findUnique({ where: { id: cargoId } });
    expect(storedCargo?.status).toBe(CargoStatus.CANCELLED);
    expect(storedDeal?.status).toBe('CANCELLED');
  });

  it('runScheduledTransitions returns immediately in test env', async () => {
    const sellerId = await createUser(Role.CARGO_OWNER);
    const buyerId = await createUser(Role.SHIP_OWNER);
    const cargoId = await createCargo(sellerId);

    const auction = await prisma.auction.create({
      data: { cargoId, endsAt: new Date(Date.now() - HOUR_MS) },
    });
    await createBid(auction.id, buyerId, '100.00');

    await transitions.runScheduledTransitions();

    expect(
      (await prisma.auction.findUnique({ where: { id: auction.id } }))?.status,
    ).toBe('OPEN');
    expect(await prisma.deal.count({ where: { auctionId: auction.id } })).toBe(
      0,
    );
  });
});
