import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CargoType, DealStatus, Role, ShipType } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seedPorts } from '../../prisma/seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Auctions (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let cargoOwnerAgent: any;
  let shipOwnerAgent: any;
  let strangerAgent: any;

  let cargoOwnerId: string;
  let shipOwnerId: string;
  let bidderId: string;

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

    cargoOwnerAgent = request.agent(app.getHttpServer());
    shipOwnerAgent = request.agent(app.getHttpServer());
    strangerAgent = request.agent(app.getHttpServer());

    cargoOwnerId = await register(
      cargoOwnerAgent,
      'auction-cargo-owner@test.dev',
      'auctioncargoowner',
      Role.CARGO_OWNER,
    );
    shipOwnerId = await register(
      shipOwnerAgent,
      'auction-ship-owner@test.dev',
      'auctionshipowner',
      Role.SHIP_OWNER,
    );
    bidderId = await register(
      strangerAgent,
      'auction-stranger@test.dev',
      'auctionstranger',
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

  describe('cargo listings', () => {
    let cargoId: string;
    let cargoData: Record<string, unknown>;
    let arrivalDateIso: string;
    let auctionId: string;

    beforeEach(async () => {
      arrivalDateIso = new Date(Date.now() + 7 * DAY_MS).toISOString();
      cargoData = validCargo({ arrivalDate: arrivalDateIso });
      const res = await cargoOwnerAgent.post('/cargos').send(cargoData);
      expect(res.status).toBe(201);
      cargoId = res.body.id;
      const auction = await prisma.auction.findFirst({
        where: { cargoId },
      });
      expect(auction).not.toBeNull();
      auctionId = auction!.id;
    });

    afterEach(async () => {
      await prisma.deal.deleteMany();
      await prisma.bid.deleteMany();
      await prisma.auction.deleteMany();
      await prisma.cargo.deleteMany();
    });

    it('exposes an OPEN auction on listing detail and a public summary', async () => {
      const detail = await cargoOwnerAgent.get(`/cargos/${cargoId}`);
      expect(detail.body.auction).toMatchObject({
        status: 'OPEN',
        bidCount: 0,
      });
      expect(new Date(detail.body.auction.endsAt).toISOString()).toBe(
        arrivalDateIso,
      );

      const publicSummary = await strangerAgent.get(`/auctions/${auctionId}`);
      expect(publicSummary.status).toBe(200);
      expect(publicSummary.body).not.toHaveProperty('bids');
      expect(publicSummary.body).not.toHaveProperty('ownBid');
      expect(publicSummary.body.winner).toBeNull();
    });

    it('returns auction null for legacy listings with no auction row', async () => {
      const legacy = await prisma.cargo.create({
        data: {
          ownerId: cargoOwnerId,
          weight: '100.000',
          type: CargoType.BULK,
          presentPortId: portA.id,
          destinationPortId: portB.id,
          arrivalDate: new Date(Date.now() + 7 * DAY_MS),
          status: 'OPEN',
        },
      });
      expect(
        (await strangerAgent.get(`/cargos/${legacy.id}`)).body.auction,
      ).toBeNull();
    });

    it('cancels the auction when the listing is deleted', async () => {
      await cargoOwnerAgent.delete(`/cargos/${cargoId}`);
      const auction = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(auction!.status).toBe('CANCELLED');
    });

    it('cancels the auction and PROPOSED deals when status moves away from OPEN', async () => {
      await prisma.bid.create({
        data: { auctionId, bidderId, price: '100.00' },
      });
      await prisma.deal.create({
        data: {
          auctionId,
          cargoId,
          buyerId: bidderId,
          sellerId: cargoOwnerId,
          price: '100.00',
          status: DealStatus.PROPOSED,
          acceptBy: new Date(Date.now() + DAY_MS),
        },
      });

      await cargoOwnerAgent
        .patch(`/cargos/${cargoId}`)
        .send({ status: 'CLOSED' })
        .expect(200);

      const auction = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(auction!.status).toBe('CANCELLED');

      const deal = await prisma.deal.findUnique({ where: { auctionId } });
      expect(deal!.status).toBe('CANCELLED');

      const bids = await prisma.bid.findMany({ where: { auctionId } });
      expect(bids.length).toBeGreaterThan(0);
      expect(bids.every((b) => b.status === 'EXPIRED')).toBe(true);
    });

    it('does not change auction endsAt when listing dates are edited', async () => {
      const auctionBefore = await prisma.auction.findUnique({
        where: { id: auctionId },
      });

      const newArrival = new Date(Date.now() + 14 * DAY_MS).toISOString();
      await cargoOwnerAgent
        .patch(`/cargos/${cargoId}`)
        .send({ arrivalDate: newArrival })
        .expect(200);

      const auctionAfter = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(auctionAfter!.endsAt.toISOString()).toBe(
        auctionBefore!.endsAt.toISOString(),
      );
    });

    it('exposes winner publicly after close with a two-decimal price while keeping bids private', async () => {
      const bid = await prisma.bid.create({
        data: { auctionId, bidderId, price: '100.00', note: 'winning bid' },
      });
      await prisma.auction.update({
        where: { id: auctionId },
        data: { status: 'CLOSED', winnerBidId: bid.id },
      });

      const publicView = await request(app.getHttpServer()).get(
        `/auctions/${auctionId}`,
      );
      expect(publicView.body.status).toBe('CLOSED');
      expect(publicView.body.winner).toMatchObject({
        bidderId,
        username: 'auctionstranger',
        price: '100.00',
      });
      expect(publicView.body).not.toHaveProperty('bids');
      expect(publicView.body).not.toHaveProperty('ownBid');

      const bidderView = await strangerAgent.get(`/auctions/${auctionId}`);
      expect(bidderView.body.winner.price).toBe('100.00');
      expect(bidderView.body.ownBid).toMatchObject({
        bidderId,
        price: '100.00',
        note: 'winning bid',
      });
      expect(bidderView.body).not.toHaveProperty('bids');

      const ownerView = await cargoOwnerAgent.get(`/auctions/${auctionId}`);
      expect(ownerView.body.bids).toHaveLength(1);
      expect(ownerView.body.bids[0]).toMatchObject({
        bidderId,
        price: '100.00',
      });
      expect(ownerView.body).not.toHaveProperty('ownBid');
    });

    it('keeps bid amounts private while OPEN: ownBid only for the bidder, bids only for the owner', async () => {
      await prisma.bid.create({
        data: { auctionId, bidderId, price: '123.45', note: 'mine' },
      });

      const anonymous = await request(app.getHttpServer()).get(
        `/auctions/${auctionId}`,
      );
      expect(anonymous.body.bidCount).toBe(1);
      expect(anonymous.body).not.toHaveProperty('bids');
      expect(anonymous.body).not.toHaveProperty('ownBid');
      expect(anonymous.body.winner).toBeNull();

      const bidderView = await strangerAgent.get(`/auctions/${auctionId}`);
      expect(bidderView.body.ownBid).toMatchObject({
        bidderId,
        price: '123.45',
        note: 'mine',
        status: 'ACTIVE',
      });
      expect(bidderView.body).not.toHaveProperty('bids');

      const ownerView = await cargoOwnerAgent.get(`/auctions/${auctionId}`);
      expect(ownerView.body.bids).toHaveLength(1);
      expect(ownerView.body.bids[0]).toMatchObject({
        bidderId,
        price: '123.45',
      });
      expect(ownerView.body).not.toHaveProperty('ownBid');
    });
  });

  describe('ship listings', () => {
    let shipId: string;
    let shipData: Record<string, unknown>;
    let departureDateIso: string;
    let auctionId: string;

    beforeEach(async () => {
      departureDateIso = new Date(Date.now() + 7 * DAY_MS).toISOString();
      shipData = validShip({ departureDate: departureDateIso });
      const res = await shipOwnerAgent.post('/ships').send(shipData);
      expect(res.status).toBe(201);
      shipId = res.body.id;
      const auction = await prisma.auction.findFirst({ where: { shipId } });
      expect(auction).not.toBeNull();
      auctionId = auction!.id;
    });

    afterEach(async () => {
      await prisma.deal.deleteMany();
      await prisma.bid.deleteMany();
      await prisma.auction.deleteMany();
      await prisma.ship.deleteMany();
    });

    it('exposes an OPEN auction on listing detail and a public summary', async () => {
      const detail = await shipOwnerAgent.get(`/ships/${shipId}`);
      expect(detail.body.auction).toMatchObject({
        status: 'OPEN',
        bidCount: 0,
      });
      expect(new Date(detail.body.auction.endsAt).toISOString()).toBe(
        departureDateIso,
      );

      const publicSummary = await strangerAgent.get(`/auctions/${auctionId}`);
      expect(publicSummary.status).toBe(200);
      expect(publicSummary.body).not.toHaveProperty('bids');
      expect(publicSummary.body).not.toHaveProperty('ownBid');
      expect(publicSummary.body.winner).toBeNull();
    });

    it('returns auction null for legacy listings with no auction row', async () => {
      const legacy = await prisma.ship.create({
        data: {
          ownerId: shipOwnerId,
          grossTonne: '1000.000',
          deadWeight: '2000.000',
          type: ShipType.BULK_CARRIER,
          presentPortId: portA.id,
          destinationPortId: portB.id,
          departureDate: new Date(Date.now() + 7 * DAY_MS),
          availableSpace: '500.000',
          status: 'OPEN',
        },
      });
      expect(
        (await strangerAgent.get(`/ships/${legacy.id}`)).body.auction,
      ).toBeNull();
    });

    it('does not change auction endsAt when listing dates are edited', async () => {
      const auctionBefore = await prisma.auction.findUnique({
        where: { id: auctionId },
      });

      const newDeparture = new Date(Date.now() + 14 * DAY_MS).toISOString();
      await shipOwnerAgent
        .patch(`/ships/${shipId}`)
        .send({ departureDate: newDeparture })
        .expect(200);

      const auctionAfter = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(auctionAfter!.endsAt.toISOString()).toBe(
        auctionBefore!.endsAt.toISOString(),
      );
    });

    it('cancels the auction when the listing is deleted', async () => {
      await shipOwnerAgent.delete(`/ships/${shipId}`);
      const auction = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(auction!.status).toBe('CANCELLED');
    });

    it('cancels the auction and PROPOSED deals when status moves away from OPEN', async () => {
      await prisma.bid.create({
        data: { auctionId, bidderId, price: '100.00' },
      });
      await prisma.deal.create({
        data: {
          auctionId,
          shipId,
          buyerId: bidderId,
          sellerId: shipOwnerId,
          price: '100.00',
          status: DealStatus.PROPOSED,
          acceptBy: new Date(Date.now() + DAY_MS),
        },
      });

      await shipOwnerAgent
        .patch(`/ships/${shipId}`)
        .send({ status: 'CLOSED' })
        .expect(200);

      const auction = await prisma.auction.findUnique({
        where: { id: auctionId },
      });
      expect(auction!.status).toBe('CANCELLED');

      const deal = await prisma.deal.findUnique({ where: { auctionId } });
      expect(deal!.status).toBe('CANCELLED');

      const bids = await prisma.bid.findMany({ where: { auctionId } });
      expect(bids.length).toBeGreaterThan(0);
      expect(bids.every((b) => b.status === 'EXPIRED')).toBe(true);
    });
  });
});
