import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { CargoType, Role } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AuctionTransitionsService } from '../auctions/auction-transitions.service.js';
import { seedPorts } from '../../prisma/seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

describe('Deal ratings (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transitions: AuctionTransitionsService;

  let ownerAgent: any; // cargo owner, seller
  let shipAgent: any; // ship owner, buyer
  let strangerAgent: any; // ship owner, no deals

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

  async function autoAccept(dealId: string): Promise<void> {
    const deal = await prisma.deal.findUnique({ where: { id: dealId } });
    await transitions.processDue(new Date(deal!.acceptBy.getTime() + HOUR_MS));
  }

  async function createCompletedCargoDeal(): Promise<{
    auctionId: string;
    cargoId: string;
    dealId: string;
  }> {
    const { auctionId, cargoId, dealId } = await createProposedCargoDeal();
    await autoAccept(dealId);
    const completed = await ownerAgent.patch(`/deals/${dealId}/complete`);
    expect(completed.status).toBe(200);
    return { auctionId, cargoId, dealId };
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

    ownerId = await register(ownerAgent, 'rating-owner@test.dev', 'rating-owner', Role.CARGO_OWNER);
    shipBidderId = await register(shipAgent, 'rating-ship@test.dev', 'rating-ship', Role.SHIP_OWNER);
    await register(strangerAgent, 'rating-stranger@test.dev', 'rating-stranger', Role.SHIP_OWNER);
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

  it('creates a rating for a completed deal as a participant', async () => {
    const { dealId } = await createCompletedCargoDeal();

    const res = await shipAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 5, comment: 'Smooth handoff' });

    expect(res.status).toBe(201);
    expect(res.body.id).toBe(dealId);
    expect(res.body.myRating).toMatchObject({
      dealId,
      raterId: shipBidderId,
      rateeId: ownerId,
      score: 5,
      comment: 'Smooth handoff',
    });
    expect(res.body.myRating.id).toEqual(expect.any(String));
    expect(res.body.myRating.createdAt).toEqual(expect.any(String));
    expect(new Date(res.body.myRating.createdAt).toISOString()).toBe(
      res.body.myRating.createdAt,
    );
    expect(res.body.canRate).toBe(false);
  });

  it('returns 409 when the same participant rates the same deal twice', async () => {
    const { dealId } = await createCompletedCargoDeal();

    const first = await shipAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 4, comment: 'Good' });
    expect(first.status).toBe(201);

    const second = await shipAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 5, comment: 'Changed my mind' });
    expect(second.status).toBe(409);
  });

  it('returns 404 for a non-participant', async () => {
    const { dealId } = await createCompletedCargoDeal();

    const res = await strangerAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 5, comment: 'Nope' });
    expect(res.status).toBe(404);
  });

  it('returns 400 when deal is not completed', async () => {
    const { dealId } = await createProposedCargoDeal();

    const res = await shipAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 5, comment: 'Too early' });
    expect(res.status).toBe(400);
  });

  it('returns 400 for invalid score/comment', async () => {
    const { dealId } = await createCompletedCargoDeal();

    const cases = [
      { score: 0 },
      { score: 6 },
      { score: 4.5 },
      {},
      { score: 1, comment: 'a'.repeat(1001) },
    ];

    for (const body of cases) {
      const res = await shipAgent.post(`/deals/${dealId}/ratings`).send(body);
      expect(res.status).toBe(400);
    }

    // deal still ratable after validation failures
    const ok = await shipAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 3 });
    expect(ok.status).toBe(201);
    expect(ok.body.myRating.comment).toBeNull();
  });

  it('includes myRating and canRate on deal reads for participants', async () => {
    const { dealId } = await createCompletedCargoDeal();
    const before = await shipAgent.get(`/deals/${dealId}`);
    expect(before.status).toBe(200);
    expect(before.body.myRating).toBeNull();
    expect(before.body.canRate).toBe(true);

    await shipAgent.post(`/deals/${dealId}/ratings`).send({ score: 4 });

    const after = await shipAgent.get(`/deals/${dealId}`);
    expect(after.body.canRate).toBe(false);
    expect(after.body.myRating).toMatchObject({ score: 4, comment: null });

    const list = await shipAgent.get('/deals?participant=me');
    const mine = list.body.find((d: any) => d.id === dealId);
    expect(mine.myRating.score).toBe(4);
    expect(mine.canRate).toBe(false);
  });

  it('exposes aggregate rating on public and own profile (no individual comments)', async () => {
    // create+complete+rate so owner gets a rating from ship user
    const { dealId } = await createCompletedCargoDeal();
    await shipAgent
      .post(`/deals/${dealId}/ratings`)
      .send({ score: 5, comment: 'private' });

    const pub = await request(app.getHttpServer()).get(`/users/${ownerId}`);
    expect(pub.status).toBe(200);
    expect(pub.body.rating).toEqual({ average: 5, count: 1 });
    expect(JSON.stringify(pub.body)).not.toContain('private');

    const me = await ownerAgent.get('/users/me');
    expect(me.status).toBe(200);
    expect(me.body.rating).toEqual({ average: 5, count: 1 });
  });
});
