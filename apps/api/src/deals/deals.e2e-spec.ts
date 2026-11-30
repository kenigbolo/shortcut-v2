import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { CargoType, Role, ShipType } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionTransitionsService } from '../auctions/auction-transitions.service.js';
import {
  AuctionEvent,
  AuctionEventsService,
} from '../auctions/auction-events.service.js';
import { seedPorts } from '../../prisma/seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

describe('Deals (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transitions: AuctionTransitionsService;
  let events: AuctionEventsService;

  let ownerAgent: any; // cargo owner, seller
  let shipAgent: any; // ship owner, buyer
  let strangerAgent: any; // ship owner, no deals
  let shipListingAgent: any; // ship owner, listing owner on ship auctions
  let cargoBidderAgent: any; // cargo owner, buyer on ship auctions

  let ownerId: string;
  let shipBidderId: string;
  let portA: { id: string; name: string };
  let portB: { id: string; name: string };

  async function register(
    agent: any,
    email: string,
    username: string,
    role: Role,
  ): Promise<string> {
    const res = await agent.post('/auth/register').send({
      email,
      username,
      password: 'Password1!',
      role,
      profile: { firstName: 'Test', lastName: 'User' },
    });
    expect(res.status).toBe(201);
    return res.body.id;
  }

  function validCargo(overrides: Record<string, unknown> = {}) {
    return {
      weight: '1250.5',
      type: CargoType.BULK,
      presentPortId: portA.id,
      destinationPortId: portB.id,
      arrivalDate: new Date(Date.now() + 7 * DAY_MS).toISOString(),
      ...overrides,
    };
  }

  function validShip(overrides: Record<string, unknown> = {}) {
    return {
      grossTonne: '25000.5',
      deadWeight: '40000',
      type: ShipType.BULK_CARRIER,
      presentPortId: portA.id,
      destinationPortId: portB.id,
      departureDate: new Date(Date.now() + 7 * DAY_MS).toISOString(),
      availableSpace: '30000',
      ...overrides,
    };
  }

  /** Create a cargo + auction, bid, close it due, return the PROPOSED deal. */
  async function createProposedCargoDeal(): Promise<{
    auctionId: string;
    cargoId: string;
    dealId: string;
  }> {
    const res = await ownerAgent.post('/cargos').send(validCargo());
    expect(res.status).toBe(201);
    const cargoId = res.body.id;
    const auction = await prisma.auction.findFirst({ where: { cargoId } });
    expect(auction).not.toBeNull();
    const auctionId = auction!.id;

    const bid = await shipAgent
      .post(`/auctions/${auctionId}/bids`)
      .send({ price: '1000.00' });
    expect(bid.status).toBe(201);

    await prisma.auction.update({
      where: { id: auctionId },
      data: { endsAt: new Date(Date.now() - HOUR_MS) },
    });
    await transitions.processDue(new Date());

    const deal = await prisma.deal.findUnique({ where: { auctionId } });
    expect(deal).not.toBeNull();
    expect(deal!.status).toBe('PROPOSED');
    return { auctionId, cargoId, dealId: deal!.id };
  }

  /** Create a ship + auction, bid, close it due, return the PROPOSED deal. */
  async function createProposedShipDeal(): Promise<{
    auctionId: string;
    shipId: string;
    dealId: string;
  }> {
    const res = await shipListingAgent.post('/ships').send(validShip());
    expect(res.status).toBe(201);
    const shipId = res.body.id;
    const auction = await prisma.auction.findFirst({ where: { shipId } });
    expect(auction).not.toBeNull();
    const auctionId = auction!.id;

    const bid = await cargoBidderAgent
      .post(`/auctions/${auctionId}/bids`)
      .send({ price: '2000.00' });
    expect(bid.status).toBe(201);

    await prisma.auction.update({
      where: { id: auctionId },
      data: { endsAt: new Date(Date.now() - HOUR_MS) },
    });
    await transitions.processDue(new Date());

    const deal = await prisma.deal.findUnique({ where: { auctionId } });
    expect(deal).not.toBeNull();
    expect(deal!.status).toBe('PROPOSED');
    return { auctionId, shipId, dealId: deal!.id };
  }

  /** Advance silence past acceptBy so the deal auto-accepts. */
  async function autoAccept(dealId: string): Promise<void> {
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    await transitions.processDue(new Date(deal!.acceptBy.getTime() + HOUR_MS));
  }

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    const cookieParser = (await import('cookie-parser')).default;
    app.use(cookieParser());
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

    ownerAgent = request.agent(app.getHttpServer());
    shipAgent = request.agent(app.getHttpServer());
    strangerAgent = request.agent(app.getHttpServer());
    shipListingAgent = request.agent(app.getHttpServer());
    cargoBidderAgent = request.agent(app.getHttpServer());

    ownerId = await register(ownerAgent, 'deal-owner@test.dev', 'deal-owner', Role.CARGO_OWNER);
    shipBidderId = await register(shipAgent, 'deal-ship@test.dev', 'deal-ship', Role.SHIP_OWNER);
    await register(strangerAgent, 'deal-stranger@test.dev', 'deal-stranger', Role.SHIP_OWNER);
    await register(shipListingAgent, 'deal-shiplist@test.dev', 'deal-shiplist', Role.SHIP_OWNER);
    await register(cargoBidderAgent, 'deal-cargobid@test.dev', 'deal-cargobid', Role.CARGO_OWNER);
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

  describe('reject', () => {
    it('seller rejects a PROPOSED deal: cancels deal + old auction + bids, opens a fresh round', async () => {
      const { auctionId, cargoId, dealId } = await createProposedCargoDeal();
      const before = Date.now();

      const seen: AuctionEvent[] = [];
      const sub = events
        .stream(auctionId)
        .subscribe((message) => seen.push(message.data as AuctionEvent));

      const rejected = await ownerAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'Wrong vessel' });
      expect(rejected.status).toBe(200);
      expect(rejected.body.status).toBe('CANCELLED');
      expect(rejected.body.rejectReason).toBe('Wrong vessel');

      // deal CANCELLED
      const deal = await prisma.deal.findUnique({ where: { id: dealId } });
      expect(deal!.status).toBe('CANCELLED');
      expect(deal!.rejectReason).toBe('Wrong vessel');

      // old auction CANCELLED, active bids EXPIRED
      const oldAuction = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(oldAuction!.status).toBe('CANCELLED');
      expect(
        (await prisma.bid.findFirst({ where: { auctionId } }))!.status,
      ).toBe('EXPIRED');

      // a NEW auction row for the same listing, 7-day window, OPEN
      const rounds = await prisma.auction.count({ where: { cargoId } });
      expect(rounds).toBe(2);
      const fresh = await prisma.auction.findFirst({
        where: { cargoId, id: { not: auctionId } },
      });
      expect(fresh!.status).toBe('OPEN');
      expect(fresh!.cargoId).toBe(cargoId);
      expect(fresh!.shipId).toBeNull();
      const endsAt = fresh!.endsAt.getTime();
      expect(endsAt).toBeGreaterThanOrEqual(before + 7 * DAY_MS - 1000);
      expect(endsAt).toBeLessThanOrEqual(Date.now() + 7 * DAY_MS + 1000);

      // listing stays OPEN through the fresh round
      expect((await ownerAgent.get(`/cargos/${cargoId}`)).body.status).toBe(
        'OPEN',
      );

      // deal.updated event, no amounts or bid lists
      const dealEvents = seen.filter((e) => e.type === 'deal.updated');
      expect(dealEvents.length).toBeGreaterThan(0);
      const last = dealEvents[dealEvents.length - 1];
      expect(last).toMatchObject({ dealId, status: 'CANCELLED' });
      expect(JSON.stringify(last)).not.toContain('price');
      expect(JSON.stringify(last)).not.toContain('bids');
      sub.unsubscribe();
    });

    it('reject on a ship auction preserves shipId-only mirroring on the new round', async () => {
      const { shipId, dealId } = await createProposedShipDeal();

      const rejected = await shipListingAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'No longer needed' });
      expect(rejected.status).toBe(200);

      const rounds = await prisma.auction.count({ where: { shipId } });
      expect(rounds).toBe(2);
      const fresh = await prisma.auction.findFirst({
        where: { shipId, status: 'OPEN' },
      });
      expect(fresh).not.toBeNull();
      expect(fresh!.shipId).toBe(shipId);
      expect(fresh!.cargoId).toBeNull();
      expect((await shipListingAgent.get(`/ships/${shipId}`)).body.status).toBe(
        'OPEN',
      );
    });

    it('only the seller can reject', async () => {
      const { dealId } = await createProposedCargoDeal();
      // buyer participant
      const buyer = await shipAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'nope' });
      expect(buyer.status).toBe(403);
      // non-participant
      const stranger = await strangerAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'nope' });
      expect(stranger.status).toBe(404);
    });

    it('only while PROPOSED', async () => {
      const { dealId } = await createProposedCargoDeal();
      const first = await ownerAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'Wrong vessel' });
      expect(first.status).toBe(200);
      const again = await ownerAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'Wrong vessel' });
      expect(again.status).toBe(400);
    });

    it('cannot reject after auto-accept', async () => {
      const { dealId } = await createProposedCargoDeal();
      await autoAccept(dealId);
      const res = await ownerAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'too late' });
      expect(res.status).toBe(400);
    });

    it('reason is required and non-empty', async () => {
      const { dealId } = await createProposedCargoDeal();
      expect((await ownerAgent.patch(`/deals/${dealId}/reject`).send({})).status).toBe(400);
      expect(
        (await ownerAgent.patch(`/deals/${dealId}/reject`).send({ reason: '' })).status,
      ).toBe(400);
      expect(
        (await ownerAgent.patch(`/deals/${dealId}/reject`)).status,
      ).toBe(400);
      // deal untouched
      const deal = await prisma.deal.findUnique({ where: { id: dealId } });
      expect(deal!.status).toBe('PROPOSED');
    });
  });

  describe('complete', () => {
    it('either participant can complete only after auto-accept', async () => {
      const { dealId, cargoId } = await createProposedCargoDeal();

      // silence window still open
      const early = await ownerAgent.patch(`/deals/${dealId}/complete`);
      expect(early.status).toBe(400);

      await autoAccept(dealId);

      const seen: AuctionEvent[] = [];
      const auction = await prisma.auction.findFirst({ where: { cargoId } });
      const sub = events
        .stream(auction!.id)
        .subscribe((message) => seen.push(message.data as AuctionEvent));

      // seller completes
      const res = await ownerAgent.patch(`/deals/${dealId}/complete`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('COMPLETED');
      expect(res.body.completedAt).not.toBeNull();

      const deal = await prisma.deal.findUnique({ where: { id: dealId } });
      expect(deal!.status).toBe('COMPLETED');
      expect(deal!.completedAt).not.toBeNull();

      const dealEvents = seen.filter((e) => e.type === 'deal.updated');
      expect(dealEvents[dealEvents.length - 1]).toMatchObject({
        dealId,
        status: 'COMPLETED',
      });
      sub.unsubscribe();
    });

    it('buyer can complete', async () => {
      const { dealId } = await createProposedCargoDeal();
      await autoAccept(dealId);
      const res = await shipAgent.patch(`/deals/${dealId}/complete`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('COMPLETED');
    });

    it('non-participant gets 404', async () => {
      const { dealId } = await createProposedCargoDeal();
      await autoAccept(dealId);
      const res = await strangerAgent.patch(`/deals/${dealId}/complete`);
      expect(res.status).toBe(404);
    });
  });

  describe('cancel', () => {
    it('either participant can cancel before COMPLETED; listing CLOSED; no new round', async () => {
      const { auctionId, cargoId, dealId } = await createProposedCargoDeal();

      const res = await shipAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'Changed plans' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(res.body.rejectReason).toBe('Changed plans');

      // buyer cancellation is terminal: auction stays CLOSED, no new round
      const auction = await prisma.auction.findUnique({ where: { id: auctionId } });
      expect(auction!.status).toBe('CLOSED');
      expect(await prisma.auction.count({ where: { cargoId } })).toBe(1);
      expect((await ownerAgent.get(`/cargos/${cargoId}`)).body.status).toBe(
        'CLOSED',
      );

      // listing stays closed on a completed read by participant
      const read = await shipAgent.get(`/deals/${dealId}`);
      expect(read.status).toBe(200);
      expect(read.body.status).toBe('CANCELLED');
    });

    it('seller can cancel while PROPOSED; not after COMPLETED', async () => {
      const { dealId } = await createProposedCargoDeal();
      const sellerCancel = await ownerAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'Seller withdraws' });
      expect(sellerCancel.status).toBe(200);
    });

    it('cannot cancel a COMPLETED deal', async () => {
      const { dealId } = await createProposedCargoDeal();
      await autoAccept(dealId);
      expect((await ownerAgent.patch(`/deals/${dealId}/complete`)).status).toBe(200);
      const res = await shipAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'too late' });
      expect(res.status).toBe(400);
      const deal = await prisma.deal.findUnique({ where: { id: dealId } });
      expect(deal!.status).toBe('COMPLETED');
    });

    it('reason is required; non-participant gets 404', async () => {
      const { dealId } = await createProposedCargoDeal();
      expect((await shipAgent.patch(`/deals/${dealId}/cancel`).send({})).status).toBe(400);
      expect(
        (await shipAgent.patch(`/deals/${dealId}/cancel`).send({ reason: '' })).status,
      ).toBe(400);
      expect(
        (await strangerAgent.patch(`/deals/${dealId}/cancel`).send({ reason: 'x' })).status,
      ).toBe(404);
    });

    it('emits deal.updated CANCELLED', async () => {
      const { auctionId, dealId } = await createProposedCargoDeal();
      const seen: AuctionEvent[] = [];
      const sub = events
        .stream(auctionId)
        .subscribe((message) => seen.push(message.data as AuctionEvent));
      const res = await shipAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'nope' });
      expect(res.status).toBe(200);
      const dealEvents = seen.filter((e) => e.type === 'deal.updated');
      expect(dealEvents[dealEvents.length - 1]).toMatchObject({
        dealId,
        status: 'CANCELLED',
      });
      sub.unsubscribe();
    });

    it('repeated cancel after rejection is idempotent and preserves the fresh round', async () => {
      const { auctionId, cargoId, dealId } = await createProposedCargoDeal();
      const seen: AuctionEvent[] = [];
      const sub = events
        .stream(auctionId)
        .subscribe((message) => seen.push(message.data as AuctionEvent));

      const rejected = await ownerAgent
        .patch(`/deals/${dealId}/reject`)
        .send({ reason: 'Wrong vessel' });
      expect(rejected.status).toBe(200);

      // round 2 is live and has a fresh active bid
      const fresh = await prisma.auction.findFirst({
        where: { cargoId, status: 'OPEN' },
      });
      expect(fresh).not.toBeNull();
      const bid = await shipAgent
        .post(`/auctions/${fresh!.id}/bids`)
        .send({ price: '900.00' });
      expect(bid.status).toBe(201);
      expect(seen.filter((e) => e.type === 'deal.updated')).toHaveLength(1);

      // seller retry on the now-CANCELLED deal
      const sellerRetry = await ownerAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'Seller retry' });
      expect(sellerRetry.status).toBe(200);
      expect(sellerRetry.body.status).toBe('CANCELLED');

      // buyer retry on the same CANCELLED deal
      const buyerRetry = await shipAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'Buyer retry' });
      expect(buyerRetry.status).toBe(200);
      expect(buyerRetry.body.status).toBe('CANCELLED');

      // round 2 untouched: no new round wiped, no bids expired, listing still open
      expect(await prisma.auction.count({ where: { cargoId } })).toBe(2);
      expect(
        (await prisma.auction.findUnique({ where: { id: fresh!.id } }))!.status,
      ).toBe('OPEN');
      expect(
        (await prisma.bid.findFirst({ where: { auctionId: fresh!.id } }))!.status,
      ).toBe('ACTIVE');
      expect((await ownerAgent.get(`/cargos/${cargoId}`)).body.status).toBe(
        'OPEN',
      );
      // idempotency: original reason kept and no extra deal.updated emissions
      expect(
        (await prisma.deal.findUnique({ where: { id: dealId } }))!.rejectReason,
      ).toBe('Wrong vessel');
      expect(seen.filter((e) => e.type === 'deal.updated')).toHaveLength(1);
      sub.unsubscribe();
    });

    it('a real cancel of a PROPOSED deal still closes the listing and leaves no OPEN round', async () => {
      const { auctionId, cargoId, dealId } = await createProposedCargoDeal();

      const res = await shipAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'Changed plans' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(
        (await prisma.auction.findUnique({ where: { id: auctionId } }))!.status,
      ).toBe('CLOSED');
      expect(
        await prisma.auction.count({ where: { cargoId, status: 'OPEN' } }),
      ).toBe(0);
      expect((await ownerAgent.get(`/cargos/${cargoId}`)).body.status).toBe(
        'CLOSED',
      );
    });

    it('a real cancel of an ACCEPTED deal still closes the listing and leaves no OPEN round', async () => {
      const { auctionId, cargoId, dealId } = await createProposedCargoDeal();
      await autoAccept(dealId);

      const res = await ownerAgent
        .patch(`/deals/${dealId}/cancel`)
        .send({ reason: 'Changed plans' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('CANCELLED');
      expect(
        (await prisma.auction.findUnique({ where: { id: auctionId } }))!.status,
      ).toBe('CLOSED');
      expect(
        await prisma.auction.count({ where: { cargoId, status: 'OPEN' } }),
      ).toBe(0);
      expect((await ownerAgent.get(`/cargos/${cargoId}`)).body.status).toBe(
        'CLOSED',
      );
    });
  });

  describe('reads', () => {
    it('GET /deals requires participant=me', async () => {
      const noParam = await ownerAgent.get('/deals');
      expect(noParam.status).toBe(400);
      const wrong = await ownerAgent.get('/deals?participant=other');
      expect(wrong.status).toBe(400);
    });

    it('GET /deals?participant=me returns only the caller deals', async () => {
      const { dealId, cargoId } = await createProposedCargoDeal();

      const mine = await ownerAgent.get('/deals?participant=me');
      expect(mine.status).toBe(200);
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0].id).toBe(dealId);
      // both seller and buyer are participants
      const buyerView = await shipAgent.get('/deals?participant=me');
      expect(buyerView.body).toHaveLength(1);
      expect(buyerView.body[0].id).toBe(dealId);
      // stranger sees nothing
      const stranger = await strangerAgent.get('/deals?participant=me');
      expect(stranger.body).toHaveLength(0);

      // DealView mirrors Prisma fields as strings + ISO dates + listing
      const view = mine.body[0];
      expect(view).toMatchObject({
        id: dealId,
        auctionId: expect.any(String),
        cargoId,
        shipId: null,
        buyerId: shipBidderId,
        sellerId: ownerId,
        price: expect.any(String),
        status: 'PROPOSED',
        rejectReason: null,
        acceptBy: expect.any(String),
        completedAt: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      expect(new Date(view.acceptBy).toISOString()).toBe(view.acceptBy);
      expect(view.listing).toMatchObject({
        id: cargoId,
        kind: 'cargo',
        from: portA.name,
        to: portB.name,
        date: expect.any(String),
      });
    });

    it('GET /deals/:id returns a deal to participants only', async () => {
      const { dealId } = await createProposedCargoDeal();
      expect((await ownerAgent.get(`/deals/${dealId}`)).status).toBe(200);
      expect((await shipAgent.get(`/deals/${dealId}`)).status).toBe(200);
      expect((await strangerAgent.get(`/deals/${dealId}`)).status).toBe(404);
    });

    it('non-participant gets 404 on reads and actions', async () => {
      const { dealId } = await createProposedCargoDeal();
      expect((await strangerAgent.get(`/deals/${dealId}`)).status).toBe(404);
      expect(
        (await strangerAgent.patch(`/deals/${dealId}/reject`).send({ reason: 'x' })).status,
      ).toBe(404);
      expect((await strangerAgent.patch(`/deals/${dealId}/complete`)).status).toBe(404);
      expect(
        (await strangerAgent.patch(`/deals/${dealId}/cancel`).send({ reason: 'x' })).status,
      ).toBe(404);
    });

    it('unknown deal id returns 404', async () => {
      expect((await ownerAgent.get('/deals/does-not-exist')).status).toBe(404);
    });

    it('ship listings produce kind=ship listing summaries', async () => {
      const { dealId, shipId } = await createProposedShipDeal();
      const res = await shipListingAgent.get(`/deals/${dealId}`);
      expect(res.status).toBe(200);
      expect(res.body.listing).toMatchObject({
        id: shipId,
        kind: 'ship',
        from: portA.name,
        to: portB.name,
      });
      expect(res.body.shipId).toBe(shipId);
      expect(res.body.cargoId).toBeNull();
      // mirrored exactly one listing set
      expect(res.body.listing.date).toEqual(expect.any(String));
    });
  });
});
