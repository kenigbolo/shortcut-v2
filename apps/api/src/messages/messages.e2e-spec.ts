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

describe('Conversations and messages (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let transitions: AuctionTransitionsService;

  let agentA: any; // cargo owner
  let agentB: any; // ship owner
  let agentC: any; // outsider

  let userA: { id: string };
  let userB: { id: string };
  let userC: { id: string };

  let portA: { id: string; name: string };
  let portB: { id: string; name: string };

  async function register(
    agent: any,
    email: string,
    username: string,
    role: Role,
  ): Promise<{ id: string }> {
    const res = await agent.post('/auth/register').send({
      email,
      username,
      password: 'Password1!',
      role,
      profile: { firstName: 'Test', lastName: 'User' },
    });
    expect(res.status).toBe(201);
    return { id: res.body.id };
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
    dealId: string;
  }> {
    const res = await agentA.post('/cargos').send(validCargo());
    expect(res.status).toBe(201);
    const cargoId = res.body.id;
    const auction = await prisma.auction.findFirst({ where: { cargoId } });
    expect(auction).not.toBeNull();
    const auctionId = auction!.id;

    const bid = await agentB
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
    return { auctionId, dealId: deal!.id };
  }

  async function cleanupMessaging() {
    // tables may not exist before migration in RED phase; ignore if missing
    await prisma.$executeRawUnsafe('DELETE FROM "Message"').catch(() => undefined);
    await prisma
      .$executeRawUnsafe('DELETE FROM "Conversation"')
      .catch(() => undefined);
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

    await cleanupMessaging();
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

    agentA = request.agent(app.getHttpServer());
    agentB = request.agent(app.getHttpServer());
    agentC = request.agent(app.getHttpServer());

    userA = await register(agentA, 'msg-a@test.dev', 'msg-a', Role.CARGO_OWNER);
    userB = await register(agentB, 'msg-b@test.dev', 'msg-b', Role.SHIP_OWNER);
    userC = await register(agentC, 'msg-c@test.dev', 'msg-c', Role.SHIP_OWNER);
  });

  beforeEach(async () => {
    await cleanupMessaging();
    await prisma.deal.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
  });

  afterAll(async () => {
    await cleanupMessaging();
    await prisma.deal.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.bid.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await app.close();
  });

  it('creates a conversation idempotently and lists inbox with unread counts', async () => {
    const created = await agentA
      .post('/conversations')
      .send({ userId: userB.id });
    expect([200, 201]).toContain(created.status);
    expect(created.body.id).toEqual(expect.any(String));
    expect(created.body.otherUser.id).toBe(userB.id);
    expect(created.body.unreadCount).toBe(0);
    expect(created.body.lastMessage).toBeNull();

    const again = await agentA
      .post('/conversations')
      .send({ userId: userB.id });
    expect([200, 201]).toContain(again.status);
    expect(again.body.id).toBe(created.body.id);

    const self = await agentA
      .post('/conversations')
      .send({ userId: userA.id });
    expect(self.status).toBe(400);

    const missing = await agentA
      .post('/conversations')
      .send({ userId: 'missing-user-id' });
    expect(missing.status).toBe(404);

    const convoId = created.body.id;

    const sent = await agentA
      .post(`/conversations/${convoId}/messages`)
      .send({ body: '  hello  ' });
    expect(sent.status).toBe(201);
    expect(sent.body).toMatchObject({
      conversationId: convoId,
      senderId: userA.id,
      body: 'hello',
      readAt: null,
    });
    expect(sent.body.id).toEqual(expect.any(String));
    expect(sent.body.createdAt).toEqual(expect.any(String));

    // get-or-create returns real view for existing conversation
    const againAfterMsgA = await agentA
      .post('/conversations')
      .send({ userId: userB.id });
    expect([200, 201]).toContain(againAfterMsgA.status);
    expect(againAfterMsgA.body.id).toBe(convoId);
    expect(againAfterMsgA.body.lastMessage).toMatchObject({
      body: 'hello',
      senderId: userA.id,
    });
    expect(againAfterMsgA.body.unreadCount).toBe(0);

    const againAfterMsgB = await agentB
      .post('/conversations')
      .send({ userId: userA.id });
    expect([200, 201]).toContain(againAfterMsgB.status);
    expect(againAfterMsgB.body.id).toBe(convoId);
    expect(againAfterMsgB.body.lastMessage).toMatchObject({
      body: 'hello',
      senderId: userA.id,
    });
    expect(againAfterMsgB.body.unreadCount).toBe(1);

    for (const body of [{ body: '' }, { body: '   ' }, { body: 'x'.repeat(2001) }]) {
      const bad = await agentA
        .post(`/conversations/${convoId}/messages`)
        .send(body);
      expect(bad.status).toBe(400);
    }

    const cList = await agentC.get(`/conversations/${convoId}/messages`);
    expect(cList.status).toBe(404);
    const cSend = await agentC
      .post(`/conversations/${convoId}/messages`)
      .send({ body: 'spy' });
    expect(cSend.status).toBe(404);
    const cRead = await agentC.post(`/conversations/${convoId}/read`);
    expect(cRead.status).toBe(404);

    const bInbox = await agentB.get('/conversations');
    expect(bInbox.status).toBe(200);
    const bConvo = bInbox.body.find((c: any) => c.id === convoId);
    expect(bConvo).toBeDefined();
    expect(bConvo.unreadCount).toBe(1);
    expect(bConvo.lastMessage).toMatchObject({ body: 'hello', senderId: userA.id });
    expect(bConvo.otherUser.id).toBe(userA.id);

    const bMessages = await agentB.get(`/conversations/${convoId}/messages`);
    expect(bMessages.status).toBe(200);
    expect(bMessages.body).toHaveLength(1);
    expect(bMessages.body[0].body).toBe('hello');

    const read = await agentB.post(`/conversations/${convoId}/read`);
    expect(read.status).toBe(200);
    expect(read.body).toEqual({ ok: true, unreadCount: 0 });

    const bInboxAfter = await agentB.get('/conversations');
    const bConvoAfter = bInboxAfter.body.find((c: any) => c.id === convoId);
    expect(bConvoAfter.unreadCount).toBe(0);

    const reply = await agentB
      .post(`/conversations/${convoId}/messages`)
      .send({ body: 'reply' });
    expect(reply.status).toBe(201);

    const aInbox = await agentA.get('/conversations');
    const aConvo = aInbox.body.find((c: any) => c.id === convoId);
    expect(aConvo.unreadCount).toBe(1);

    const aRead = await agentA.post(`/conversations/${convoId}/read`);
    expect(aRead.status).toBe(200);
    expect(aRead.body).toEqual({ ok: true, unreadCount: 0 });
  });

  it('requires deal participant when dealId is provided and hides missing deal', async () => {
    const { dealId } = await createProposedCargoDeal();

    // outsider C is not a participant on A/B deal
    const forbidden = await agentC
      .post('/conversations')
      .send({ userId: userA.id, dealId });
    expect(forbidden.status).toBe(404);

    // A is a participant but target B is not the counterparty (C is) => 404
    const res2 = await agentA.post('/cargos').send(validCargo());
    expect(res2.status).toBe(201);
    const auction2 = await prisma.auction.findFirst({
      where: { cargoId: res2.body.id },
    });
    expect(auction2).not.toBeNull();
    const bid2 = await agentC
      .post(`/auctions/${auction2!.id}/bids`)
      .send({ price: '900.00' });
    expect(bid2.status).toBe(201);
    await prisma.auction.update({
      where: { id: auction2!.id },
      data: { endsAt: new Date(Date.now() - HOUR_MS) },
    });
    await transitions.processDue(new Date());
    const dealAC = await prisma.deal.findUnique({
      where: { auctionId: auction2!.id },
    });
    expect(dealAC).not.toBeNull();
    expect(dealAC!.buyerId).toBe(userC.id);

    const wrongPair = await agentA
      .post('/conversations')
      .send({ userId: userB.id, dealId: dealAC!.id });
    expect(wrongPair.status).toBe(404);

    const missingDeal = await agentA
      .post('/conversations')
      .send({ userId: userB.id, dealId: 'no-such-deal' });
    expect(missingDeal.status).toBe(404);

    // valid participant + valid deal works and stores dealId
    const ok = await agentA
      .post('/conversations')
      .send({ userId: userB.id, dealId });
    expect([200, 201]).toContain(ok.status);
    expect(ok.body.dealId).toBe(dealId);
  });
});
