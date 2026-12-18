import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { CargoType, DealStatus, Role, ShipType } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionEventsService } from '../auctions/auction-events.service.js';
import { seedPorts } from '../../prisma/seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Bids (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let ownerAgent: any; // cargo owner, listing owner
  let shipAgent: any; // ship owner, bidder on cargo auctions
  let strangerAgent: any; // ship owner, no bids
  let brokerAgent: any; // broker
  let cargoBidderAgent: any; // cargo owner, bidder on ship auctions
  let shipListingAgent: any; // ship owner, listing owner on ship auctions

  let ownerId: string;
  let shipBidderId: string;
  let brokerId: string;
  let cargoBidderId: string;
  let shipListingOwnerId: string;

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
      description: 'Steel coils',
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
      price: '1500.50',
      ...overrides,
    };
  }

  async function createCargoAuction(): Promise<{
    auctionId: string;
    cargoId: string;
  }> {
    const res = await ownerAgent.post('/cargos').send(validCargo());
    expect(res.status).toBe(201);
    const cargoId = res.body.id;
    const auction = await prisma.auction.findFirst({
      where: { cargoId },
    });
    expect(auction).not.toBeNull();
    return { auctionId: auction!.id, cargoId };
  }

  async function createShipAuction(): Promise<{
    auctionId: string;
    shipId: string;
  }> {
    const res = await shipListingAgent.post('/ships').send(validShip());
    expect(res.status).toBe(201);
    const shipId = res.body.id;
    const auction = await prisma.auction.findFirst({
      where: { shipId },
    });
    expect(auction).not.toBeNull();
    return { auctionId: auction!.id, shipId };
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

    // Start from a known state. Children first so RESTRICT port FKs are clear.
    await prisma.deal.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.auction.deleteMany();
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
    brokerAgent = request.agent(app.getHttpServer());
    cargoBidderAgent = request.agent(app.getHttpServer());
    shipListingAgent = request.agent(app.getHttpServer());

    ownerId = await register(
      ownerAgent,
      'bid-owner@test.dev',
      'bidowner',
      Role.CARGO_OWNER,
    );
    shipBidderId = await register(
      shipAgent,
      'bid-ship@test.dev',
      'bidship',
      Role.SHIP_OWNER,
    );
    await register(
      strangerAgent,
      'bid-stranger@test.dev',
      'bidstranger',
      Role.SHIP_OWNER,
    );
    brokerId = await register(
      brokerAgent,
      'bid-broker@test.dev',
      'bidbroker',
      Role.BROKER,
    );
    cargoBidderId = await register(
      cargoBidderAgent,
      'bid-cargo-bidder@test.dev',
      'bidcargobidder',
      Role.CARGO_OWNER,
    );
    shipListingOwnerId = await register(
      shipListingAgent,
      'bid-ship-owner@test.dev',
      'bidshipowner',
      Role.SHIP_OWNER,
    );
  });

  afterAll(async () => {
    await prisma.deal.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.matchScore.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await app.close();
  });

  afterEach(async () => {
    await prisma.deal.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
  });

  describe('cargo auctions', () => {
    it('places, replaces, reads back privately, counts, and keeps public views private', async () => {
      const { auctionId } = await createCargoAuction();

      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '12400.00', note: 'Prompt shipment' });
      expect(placed.status).toBe(201);
      expect(placed.body).toMatchObject({ price: '12400.00', status: 'ACTIVE' });

      const replaced = await shipAgent
        .patch(`/bids/${placed.body.id}`)
        .send({ price: '12000.00' });
      expect(replaced.status).toBe(200);
      expect(replaced.body.price).toBe('12000.00');

      expect(
        (await shipAgent.get(`/auctions/${auctionId}`)).body,
      ).toMatchObject({ bidCount: 1 });

      const stranger = await strangerAgent.get(`/auctions/${auctionId}`);
      expect(stranger.body).not.toHaveProperty('bids');
      expect(stranger.body).not.toHaveProperty('ownBid');
      expect(
        (await shipAgent.get(`/auctions/${auctionId}`)).body.ownBid.price,
      ).toBe('12000.00');
      expect(
        (await ownerAgent.get(`/auctions/${auctionId}`)).body.bids[0].price,
      ).toBe('12000.00');
    });

    it('keeps one bid per bidder; re-placing upserts and resets status', async () => {
      const { auctionId } = await createCargoAuction();

      const first = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      const second = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '90.00' });
      expect(second.body.id).toBe(first.body.id);
      expect((await shipAgent.get(`/auctions/${auctionId}`)).body.bidCount).toBe(
        1,
      );

      // withdraw then re-place resets to ACTIVE
      await shipAgent.delete(`/bids/${first.body.id}`);
      expect((await shipAgent.get(`/auctions/${auctionId}`)).body.bidCount).toBe(
        0,
      );
      const replaced = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '95.00' });
      expect(replaced.body.status).toBe('ACTIVE');
      expect((await shipAgent.get(`/auctions/${auctionId}`)).body.bidCount).toBe(
        1,
      );
    });

    it('rejects a cargo owner bidding on a cargo auction with 403', async () => {
      const { auctionId } = await createCargoAuction();
      const res = await cargoBidderAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(res.status).toBe(403);
    });

    it('rejects a broker with 403', async () => {
      const { auctionId } = await createCargoAuction();
      const res = await brokerAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(res.status).toBe(403);
      expect(brokerId).toBeTruthy();
    });

    it('rejects the listing owner with 403', async () => {
      const { auctionId } = await createCargoAuction();
      const res = await ownerAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(res.status).toBe(403);
      expect(ownerId).toBeTruthy();
    });

    it.each([
      ['0', 'zero'],
      ['-1', 'negative'],
      ['0.001', 'more than two decimals'],
    ])('rejects price %s (%s) with 400', async (price) => {
      const { auctionId } = await createCargoAuction();
      const res = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price });
      expect(res.status).toBe(400);
    });

    it('rejects an oversized price with 400 and emits no bid.count', async () => {
      const { auctionId } = await createCargoAuction();
      const events = app.get(AuctionEventsService);
      const seen: any[] = [];
      const sub = events.stream(auctionId).subscribe((e) => seen.push(e.data));

      // 11 integer digits exceeds Decimal(12,2) (10 integer + 2 fraction).
      const res = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '12345678901.00' });
      sub.unsubscribe();

      expect(res.status).toBe(400);
      expect(seen).toEqual([]);
      expect(await prisma.bid.count({ where: { auctionId } })).toBe(0);
    });

    it('rejects a note over 1000 chars with 400', async () => {
      const { auctionId } = await createCargoAuction();
      const res = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00', note: 'x'.repeat(1001) });
      expect(res.status).toBe(400);
    });

    it.each([
      ['an empty body', {}],
      ['price: null', { price: null }],
    ])(
      'rejects PATCH with %s using 400 and leaves the bid unchanged',
      async (_label, patch) => {
        const { auctionId } = await createCargoAuction();
        const placed = await shipAgent
          .post(`/auctions/${auctionId}/bids`)
          .send({ price: '100.00', note: 'original' });
        expect(placed.status).toBe(201);

        const events = app.get(AuctionEventsService);
        const seen: any[] = [];
        const sub = events
          .stream(auctionId)
          .subscribe((e) => seen.push(e.data));

        const res = await shipAgent
          .patch(`/bids/${placed.body.id}`)
          .send(patch);
        sub.unsubscribe();

        expect(res.status).toBe(400);
        expect(seen).toEqual([]);

        const stored = await prisma.bid.findUnique({
          where: { id: placed.body.id },
        });
        expect(stored!.price.toFixed(2)).toBe('100.00');
        expect(stored!.note).toBe('original');
        expect(stored!.status).toBe('ACTIVE');
        expect(
          (await shipAgent.get(`/auctions/${auctionId}`)).body.bidCount,
        ).toBe(1);
      },
    );

    it('clears note when PATCH sets note to null', async () => {
      const { auctionId } = await createCargoAuction();
      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00', note: 'original' });
      expect(placed.status).toBe(201);

      const res = await shipAgent
        .patch(`/bids/${placed.body.id}`)
        .send({ note: null });

      expect(res.status).toBe(200);
      expect(res.body.note).toBeNull();

      const stored = await prisma.bid.findUnique({ where: { id: placed.body.id } });
      expect(stored!.price.toFixed(2)).toBe('100.00');
      expect(stored!.note).toBeNull();
    });

    it('rejects a bid after endsAt with 400', async () => {
      const { auctionId } = await createCargoAuction();
      await prisma.auction.update({
        where: { id: auctionId },
        data: { endsAt: new Date(Date.now() - 1000) },
      });
      const res = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(res.status).toBe(400);
    });

    it('rejects bidding on a non-OPEN auction with 400', async () => {
      const { auctionId } = await createCargoAuction();
      await prisma.auction.update({
        where: { id: auctionId },
        data: { status: 'CANCELLED' },
      });
      const res = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(res.status).toBe(400);
    });

    it('withdraws a bid: DELETE returns WITHDRAWN and bidCount drops to 0', async () => {
      const { auctionId } = await createCargoAuction();
      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(placed.status).toBe(201);

      const withdrawn = await shipAgent.delete(`/bids/${placed.body.id}`);
      expect(withdrawn.status).toBe(200);
      expect(withdrawn.body.status).toBe('WITHDRAWN');
      expect(withdrawn.body.id).toBe(placed.body.id);

      expect((await shipAgent.get(`/auctions/${auctionId}`)).body.bidCount).toBe(
        0,
      );
      const stored = await prisma.bid.findUnique({
        where: { id: placed.body.id },
      });
      expect(stored!.status).toBe('WITHDRAWN');
    });

    it('rejects updating or withdrawing a withdrawn bid with 400', async () => {
      const { auctionId } = await createCargoAuction();
      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00', note: 'keep' });
      expect(placed.status).toBe(201);

      const withdrawn = await shipAgent.delete(`/bids/${placed.body.id}`);
      expect(withdrawn.status).toBe(200);

      const patched = await shipAgent
        .patch(`/bids/${placed.body.id}`)
        .send({ price: '90.00' });
      expect(patched.status).toBe(400);

      const withdrawnAgain = await shipAgent.delete(`/bids/${placed.body.id}`);
      expect(withdrawnAgain.status).toBe(400);

      const stored = await prisma.bid.findUnique({ where: { id: placed.body.id } });
      expect(stored!.status).toBe('WITHDRAWN');
      expect(stored!.price.toFixed(2)).toBe('100.00');
      expect(stored!.note).toBe('keep');
    });

    it('only the bidder can update or withdraw', async () => {
      const { auctionId } = await createCargoAuction();
      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });

      const patchOther = await strangerAgent
        .patch(`/bids/${placed.body.id}`)
        .send({ price: '1.00' });
      expect(patchOther.status).toBe(403);

      const deleteOther = await strangerAgent.delete(`/bids/${placed.body.id}`);
      expect(deleteOther.status).toBe(403);

      expect((await shipAgent.get(`/auctions/${auctionId}`)).body.bidCount).toBe(
        1,
      );
    });

    it('404s unknown bid ids', async () => {
      expect(
        (await shipAgent.patch('/bids/nope').send({ price: '1.00' })).status,
      ).toBe(404);
      expect((await shipAgent.delete('/bids/nope')).status).toBe(404);
    });

    it('emits bid.count with count only after every successful mutation', async () => {
      const { auctionId } = await createCargoAuction();
      const events = app.get(AuctionEventsService);
      const seen: any[] = [];
      const sub = events.stream(auctionId).subscribe((e) => seen.push(e.data));

      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '12400.00', note: 'Prompt shipment' });
      await shipAgent.patch(`/bids/${placed.body.id}`).send({ price: '12000.00' });
      await shipAgent.delete(`/bids/${placed.body.id}`);
      sub.unsubscribe();

      expect(seen).toEqual([
        { type: 'bid.count', auctionId, bidCount: 1 },
        { type: 'bid.count', auctionId, bidCount: 1 },
        { type: 'bid.count', auctionId, bidCount: 0 },
      ]);
      const serialized = JSON.stringify(seen);
      expect(serialized).not.toContain('12400');
      expect(serialized).not.toContain('12000');
      expect(serialized).not.toContain('price');
      expect(serialized).not.toContain('note');
    });
  });

  describe('ship auctions', () => {
    it('lets a cargo owner bid and rejects the ship-owning listing owner', async () => {
      const { auctionId } = await createShipAuction();

      // ship-owning listing owner cannot bid
      const ownerAttempt = await shipListingAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(ownerAttempt.status).toBe(403);

      // other ship owners cannot bid on ship auctions
      const shipAttempt = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00' });
      expect(shipAttempt.status).toBe(403);

      // cargo owner can bid
      const placed = await cargoBidderAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '500.00' });
      expect(placed.status).toBe(201);
      expect(placed.body.price).toBe('500.00');
      expect(cargoBidderId).toBeTruthy();
      expect(shipListingOwnerId).toBeTruthy();

      // listing owner sees bids, bidder sees ownBid
      expect(
        (await shipListingAgent.get(`/auctions/${auctionId}`)).body.bids,
      ).toHaveLength(1);
      expect(
        (await cargoBidderAgent.get(`/auctions/${auctionId}`)).body.ownBid
          .price,
      ).toBe('500.00');
    });
  });

  describe('GET /bids/mine', () => {
    it('returns own bids with listing summary and deal info', async () => {
      const { auctionId, cargoId } = await createCargoAuction();

      const empty = await shipAgent.get('/bids/mine');
      expect(empty.status).toBe(200);
      expect(empty.body).toEqual([]);

      const placed = await shipAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '100.00', note: 'mine' });
      expect(placed.status).toBe(201);

      // no deal yet
      const mine = await shipAgent.get('/bids/mine');
      expect(mine.status).toBe(200);
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0]).toMatchObject({
        id: placed.body.id,
        price: '100.00',
        status: 'ACTIVE',
        note: 'mine',
        bidderId: shipBidderId,
        auctionId,
        deal: null,
        listing: {
          id: cargoId,
          kind: 'cargo',
        },
      });

      // listing owner sees nothing in /bids/mine
      expect((await ownerAgent.get('/bids/mine')).body).toEqual([]);

      // after a deal exists, deal is surfaced
      await prisma.deal.create({
        data: {
          auctionId,
          cargoId,
          buyerId: shipBidderId,
          sellerId: ownerId,
          price: '100.00',
          status: DealStatus.PROPOSED,
          acceptBy: new Date(Date.now() + DAY_MS),
        },
      });
      const withDeal = await shipAgent.get('/bids/mine');
      const deal = withDeal.body[0].deal;
      expect(deal.status).toBe(DealStatus.PROPOSED);
      expect(typeof deal.id).toBe('string');
      expect(Object.keys(deal).sort()).toEqual(['id', 'status']);
    });

    it('works for ship auctions and surfaces kind', async () => {
      const { auctionId, shipId } = await createShipAuction();
      await cargoBidderAgent
        .post(`/auctions/${auctionId}/bids`)
        .send({ price: '42.50' });

      const mine = await cargoBidderAgent.get('/bids/mine');
      expect(mine.body).toHaveLength(1);
      expect(mine.body[0]).toMatchObject({
        auctionId,
        listing: { id: shipId, kind: 'ship' },
        deal: null,
      });
    });
  });
});
