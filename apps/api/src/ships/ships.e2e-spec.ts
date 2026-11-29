import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { CargoType, Role, ShipStatus, ShipType } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seedPorts } from '../../prisma/seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Ships (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let ownerAgent: any;
  let otherAgent: any;
  let cargoAgent: any;
  let brokerAgent: any;

  let ownerId: string;
  let otherId: string;

  let portA: { id: string; name: string };
  let portB: { id: string; name: string };
  let portC: { id: string; name: string };

  const futureDate = (days = 7) =>
    new Date(Date.now() + days * DAY_MS).toISOString();
  const pastDate = () => new Date(Date.now() - DAY_MS).toISOString();

  const validShip = (overrides: Record<string, unknown> = {}) => ({
    grossTonne: '25000.5',
    deadWeight: '40000',
    imo: 'IMO1234567',
    type: ShipType.BULK_CARRIER,
    presentPortId: portA.id,
    destinationPortId: portB.id,
    departureDate: futureDate(),
    availableSpace: '30000',
    price: '1500.50',
    ...overrides,
  });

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

  async function createShip(
    agent: any,
    overrides: Record<string, unknown> = {},
  ) {
    const res = await agent.post('/ships').send(validShip(overrides));
    expect(res.status).toBe(201);
    return res.body;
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

    // Children first so RESTRICT port FKs are clear, as in the cargo suite.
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
      take: 3,
    });
    portA = ports[0];
    portB = ports[1];
    portC = ports[2];

    ownerAgent = request.agent(app.getHttpServer());
    otherAgent = request.agent(app.getHttpServer());
    cargoAgent = request.agent(app.getHttpServer());
    brokerAgent = request.agent(app.getHttpServer());

    ownerId = await register(
      ownerAgent,
      'ship-owner@test.dev',
      'shipowner',
      Role.SHIP_OWNER,
    );
    otherId = await register(
      otherAgent,
      'ship-other@test.dev',
      'shipother',
      Role.SHIP_OWNER,
    );
    await register(
      cargoAgent,
      'cargo-owner@ships.test.dev',
      'cargoowners',
      Role.CARGO_OWNER,
    );
    await register(
      brokerAgent,
      'broker@ships.test.dev',
      'brokers',
      Role.BROKER,
    );
  });

  beforeEach(async () => {
    await prisma.matchScore.deleteMany();
    await prisma.ship.deleteMany();
    await prisma.cargo.deleteMany();
  });

  afterAll(async () => {
    await prisma.matchScore.deleteMany();
    await prisma.ship.deleteMany();
    await prisma.cargo.deleteMany();
    await app.close();
  });

  describe('POST /ships', () => {
    it('creates a ship listing for a ship owner', async () => {
      const res = await ownerAgent.post('/ships').send(validShip());

      expect(res.status).toBe(201);
      expect(res.body.id).toBeTruthy();
      expect(res.body.ownerId).toBe(ownerId);
      expect(res.body.grossTonne).toBe('25000.5');
      expect(res.body.deadWeight).toBe('40000');
      expect(res.body.imo).toBe('IMO1234567');
      expect(res.body.type).toBe(ShipType.BULK_CARRIER);
      expect(res.body.status).toBe(ShipStatus.OPEN);
      expect(res.body.availableSpace).toBe('30000');
      expect(res.body.price).toBe('1500.5');
      expect(res.body.presentPort).toEqual({
        id: portA.id,
        name: portA.name,
        country: expect.any(String),
      });
      expect(res.body.destinationPort.id).toBe(portB.id);
      expect(new Date(res.body.departureDate).getTime()).toBeGreaterThan(
        Date.now(),
      );
      expect(res.body.createdAt).toBeTruthy();
      expect(res.body.updatedAt).toBeTruthy();
    });

    it('allows omitting optional fields', async () => {
      const res = await ownerAgent.post('/ships').send({
        grossTonne: '25000',
        deadWeight: '40000',
        type: ShipType.TANKER,
        presentPortId: portA.id,
        departureDate: futureDate(),
        availableSpace: '30000',
      });

      expect(res.status).toBe(201);
      expect(res.body.imo).toBeNull();
      expect(res.body.destinationPort).toBeNull();
      expect(res.body.price).toBeNull();
    });

    it.each([Role.CARGO_OWNER, Role.BROKER])(
      'rejects role=%s with 403',
      async (role) => {
        const agent = role === Role.CARGO_OWNER ? cargoAgent : brokerAgent;
        const res = await agent.post('/ships').send(validShip());
        expect(res.status).toBe(403);
      },
    );

    it('rejects anonymous requests with 401', async () => {
      const res = await request(app.getHttpServer())
        .post('/ships')
        .send(validShip());
      expect(res.status).toBe(401);
    });

    it('rejects an unknown present port with 400', async () => {
      const res = await ownerAgent
        .post('/ships')
        .send(validShip({ presentPortId: 'does-not-exist' }));
      expect(res.status).toBe(400);
    });

    it('rejects an unknown destination port with 400', async () => {
      const res = await ownerAgent
        .post('/ships')
        .send(validShip({ destinationPortId: 'does-not-exist' }));
      expect(res.status).toBe(400);
    });

    it('rejects a past departure date with 400', async () => {
      const res = await ownerAgent
        .post('/ships')
        .send(validShip({ departureDate: pastDate() }));
      expect(res.status).toBe(400);
    });

    it('rejects an unknown field with 400', async () => {
      const res = await ownerAgent
        .post('/ships')
        .send(validShip({ ownerId: 'someone-else' }));
      expect(res.status).toBe(400);
    });

    it('rejects missing required fields with 400', async () => {
      const res = await ownerAgent
        .post('/ships')
        .send({ type: ShipType.TANKER });
      expect(res.status).toBe(400);
    });

    it.each(['grossTonne', 'deadWeight', 'availableSpace'])(
      'rejects %s=0 with 400',
      async (field) => {
        const res = await ownerAgent
          .post('/ships')
          .send(validShip({ [field]: '0' }));
        expect(res.status).toBe(400);
      },
    );

    it.each(['0', '-1', 'not-a-number'])(
      'rejects availableSpace=%j with 400',
      async (availableSpace) => {
        const res = await ownerAgent
          .post('/ships')
          .send(validShip({ availableSpace }));
        expect(res.status).toBe(400);
      },
    );

    it('rejects availableSpace greater than deadWeight with 400', async () => {
      const res = await ownerAgent
        .post('/ships')
        .send(validShip({ deadWeight: '1000', availableSpace: '1001' }));
      expect(res.status).toBe(400);
    });
  });

  describe('GET /ships', () => {
    it('returns the paginated envelope and only OPEN listings by default', async () => {
      await createShip(ownerAgent);
      const cancelled = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${cancelled.id}`).expect(200);

      const res = await request(app.getHttpServer()).get('/ships');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page: 1, limit: 20, total: 1 });
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].status).toBe(ShipStatus.OPEN);
      expect(res.body.data[0].presentPort.name).toBe(portA.name);
    });

    it('filters by present port id and name', async () => {
      await createShip(ownerAgent, { presentPortId: portA.id });
      await createShip(ownerAgent, { presentPortId: portC.id });

      const byId = await request(app.getHttpServer()).get(
        `/ships?presentPort=${portC.id}`,
      );
      expect(byId.status).toBe(200);
      expect(byId.body.total).toBe(1);
      expect(byId.body.data[0].presentPort.id).toBe(portC.id);

      const byName = await request(app.getHttpServer()).get(
        `/ships?presentPort=${encodeURIComponent(portA.name)}`,
      );
      expect(byName.status).toBe(200);
      expect(byName.body.total).toBe(1);
      expect(byName.body.data[0].presentPort.id).toBe(portA.id);
    });

    it('filters by destination port', async () => {
      await createShip(ownerAgent, { destinationPortId: portB.id });
      await createShip(ownerAgent, { destinationPortId: portC.id });

      const res = await request(app.getHttpServer()).get(
        `/ships?destinationPort=${portC.id}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].destinationPort.id).toBe(portC.id);
    });

    it('filters by ship type', async () => {
      await createShip(ownerAgent, { type: ShipType.BULK_CARRIER });
      await createShip(ownerAgent, { type: ShipType.TANKER });

      const res = await request(app.getHttpServer()).get(
        `/ships?type=${ShipType.TANKER}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].type).toBe(ShipType.TANKER);
    });

    it('filters by status without leaking non-OPEN listings anonymously', async () => {
      await createShip(ownerAgent);
      const cancelled = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${cancelled.id}`).expect(200);

      const openRes = await request(app.getHttpServer()).get(
        `/ships?status=${ShipStatus.OPEN}`,
      );
      expect(openRes.status).toBe(200);
      expect(openRes.body.total).toBe(1);

      const cancelledRes = await request(app.getHttpServer()).get(
        `/ships?status=${ShipStatus.CANCELLED}`,
      );
      expect(cancelledRes.status).toBe(200);
      expect(cancelledRes.body.total).toBe(0);
      expect(cancelledRes.body.data).toEqual([]);
    });

    it('filters by space range', async () => {
      await createShip(ownerAgent, { availableSpace: '100' });
      await createShip(ownerAgent, { availableSpace: '1000' });

      const min = await request(app.getHttpServer()).get('/ships?minSpace=500');
      expect(min.status).toBe(200);
      expect(min.body.total).toBe(1);
      expect(min.body.data[0].availableSpace).toBe('1000');

      const max = await request(app.getHttpServer()).get('/ships?maxSpace=500');
      expect(max.status).toBe(200);
      expect(max.body.total).toBe(1);
      expect(max.body.data[0].availableSpace).toBe('100');
    });

    it('filters by departure date range', async () => {
      await createShip(ownerAgent, { departureDate: futureDate(2) });
      await createShip(ownerAgent, { departureDate: futureDate(40) });

      const from = await request(app.getHttpServer()).get(
        `/ships?fromDate=${encodeURIComponent(futureDate(10))}`,
      );
      expect(from.status).toBe(200);
      expect(from.body.total).toBe(1);

      const to = await request(app.getHttpServer()).get(
        `/ships?toDate=${encodeURIComponent(futureDate(10))}`,
      );
      expect(to.status).toBe(200);
      expect(to.body.total).toBe(1);
    });

    it('paginates results', async () => {
      await createShip(ownerAgent);
      await createShip(ownerAgent);
      await createShip(ownerAgent);

      const page1 = await request(app.getHttpServer()).get(
        '/ships?page=1&limit=2',
      );
      expect(page1.status).toBe(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.total).toBe(3);
      expect(page1.body.page).toBe(1);
      expect(page1.body.limit).toBe(2);

      const page2 = await request(app.getHttpServer()).get(
        '/ships?page=2&limit=2',
      );
      expect(page2.status).toBe(200);
      expect(page2.body.data).toHaveLength(1);
    });

    it('rejects unknown query parameters', async () => {
      const res = await request(app.getHttpServer()).get('/ships?foo=bar');
      expect(res.status).toBe(400);
    });

    it.each(['0', '101', 'abc'])('rejects limit=%j with 400', async (limit) => {
      const res = await request(app.getHttpServer()).get(
        `/ships?limit=${limit}`,
      );
      expect(res.status).toBe(400);
    });

    it('rejects an invalid type filter with 400', async () => {
      const res = await request(app.getHttpServer()).get('/ships?type=NOPE');
      expect(res.status).toBe(400);
    });

    it('rejects an invalid space filter with 400', async () => {
      const res = await request(app.getHttpServer()).get('/ships?minSpace=abc');
      expect(res.status).toBe(400);
    });
  });

  describe('GET /ships/:id', () => {
    it('returns public detail with ports and the owner username', async () => {
      const created = await createShip(ownerAgent);

      const res = await request(app.getHttpServer()).get(
        `/ships/${created.id}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(created.id);
      expect(res.body.ownerId).toBe(ownerId);
      expect(res.body.owner).toEqual({ id: ownerId, username: 'shipowner' });
      expect(res.body.presentPort).toEqual({
        id: portA.id,
        name: portA.name,
        country: expect.any(String),
      });
      expect(res.body.destinationPort.id).toBe(portB.id);
    });

    it('returns 404 for a missing ship', async () => {
      const res = await request(app.getHttpServer()).get('/ships/nope');
      expect(res.status).toBe(404);
    });

    it('returns 404 for a cancelled ship to anonymous and non-owner users', async () => {
      const created = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${created.id}`).expect(200);

      const anonymous = await request(app.getHttpServer()).get(
        `/ships/${created.id}`,
      );
      expect(anonymous.status).toBe(404);

      const nonOwner = await otherAgent.get(`/ships/${created.id}`);
      expect(nonOwner.status).toBe(404);
    });

    it('lets the owner read their own cancelled ship', async () => {
      const created = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${created.id}`).expect(200);

      const res = await ownerAgent.get(`/ships/${created.id}`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe(ShipStatus.CANCELLED);
    });

    it('lets an admin read a non-OPEN ship', async () => {
      const created = await createShip(ownerAgent);
      await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ status: ShipStatus.CLOSED })
        .expect(200);

      const adminToken = jwt.sign(
        {
          sub: 'admin-id',
          role: Role.ADMIN,
          email: 'admin@test.dev',
          type: 'access',
        },
        process.env.JWT_ACCESS_SECRET!,
      );
      const res = await request(app.getHttpServer())
        .get(`/ships/${created.id}`)
        .set('Cookie', `access_token=${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe(ShipStatus.CLOSED);
    });

    it('does not expose match scores', async () => {
      const created = await createShip(ownerAgent);
      const cargo = await prisma.cargo.create({
        data: {
          ownerId: ownerId,
          weight: 100,
          type: CargoType.BULK,
          presentPortId: portA.id,
          destinationPortId: portB.id,
          arrivalDate: new Date(futureDate()),
        },
      });
      await prisma.matchScore.create({
        data: { cargoId: cargo.id, shipId: created.id, confidence: 0.9 },
      });

      const detail = await request(app.getHttpServer()).get(
        `/ships/${created.id}`,
      );
      expect(detail.status).toBe(200);
      expect(detail.body).not.toHaveProperty('matchScore');
      expect(detail.body).not.toHaveProperty('matchScores');
      expect(JSON.stringify(detail.body)).not.toContain('confidence');

      const list = await request(app.getHttpServer()).get('/ships');
      expect(list.status).toBe(200);
      expect(JSON.stringify(list.body)).not.toContain('confidence');
    });
  });

  describe('PATCH /ships/:id', () => {
    it('updates a ship listing for its owner', async () => {
      const created = await createShip(ownerAgent);

      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ availableSpace: '20000', price: '999.99' });

      expect(res.status).toBe(200);
      expect(res.body.availableSpace).toBe('20000');
      expect(res.body.price).toBe('999.99');
    });

    it('rejects a non-owner ship owner with 403', async () => {
      const created = await createShip(ownerAgent);
      const res = await otherAgent
        .patch(`/ships/${created.id}`)
        .send({ imo: 'Hijacked' });
      expect(res.status).toBe(403);
    });

    it.each([Role.CARGO_OWNER, Role.BROKER])(
      'rejects role=%s with 403',
      async (role) => {
        const created = await createShip(ownerAgent);
        const agent = role === Role.CARGO_OWNER ? cargoAgent : brokerAgent;
        const res = await agent
          .patch(`/ships/${created.id}`)
          .send({ imo: 'Hijacked' });
        expect(res.status).toBe(403);
      },
    );

    it('rejects anonymous requests with 401', async () => {
      const created = await createShip(ownerAgent);
      const res = await request(app.getHttpServer())
        .patch(`/ships/${created.id}`)
        .send({ imo: 'Hijacked' });
      expect(res.status).toBe(401);
    });

    it('rejects an unknown field with 400', async () => {
      const created = await createShip(ownerAgent);
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ ownerId: otherId });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown port with 400', async () => {
      const created = await createShip(ownerAgent);
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ destinationPortId: 'does-not-exist' });
      expect(res.status).toBe(400);
    });

    it('rejects nulling a required field with 400', async () => {
      const created = await createShip(ownerAgent);
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ deadWeight: null });
      expect(res.status).toBe(400);
    });

    it('allows clearing the optional destination port', async () => {
      const created = await createShip(ownerAgent);
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ destinationPortId: null });
      expect(res.status).toBe(200);
      expect(res.body.destinationPort).toBeNull();
    });

    it('allows editing a departure date into the past (no date revalidation)', async () => {
      const created = await createShip(ownerAgent);
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ departureDate: pastDate() });
      expect(res.status).toBe(200);
      expect(new Date(res.body.departureDate).getTime()).toBeLessThan(
        Date.now(),
      );
    });

    it('rejects raising availableSpace above deadWeight with 400', async () => {
      const created = await createShip(ownerAgent, {
        deadWeight: '40000',
        availableSpace: '30000',
      });
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ availableSpace: '40001' });
      expect(res.status).toBe(400);
    });

    it('rejects lowering deadWeight below availableSpace with 400', async () => {
      const created = await createShip(ownerAgent, {
        deadWeight: '40000',
        availableSpace: '30000',
      });
      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ deadWeight: '29999' });
      expect(res.status).toBe(400);
    });

    it('toggles OPEN to CLOSED and hides it from public browse', async () => {
      const created = await createShip(ownerAgent);

      const closed = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ status: ShipStatus.CLOSED });
      expect(closed.status).toBe(200);
      expect(closed.body.status).toBe(ShipStatus.CLOSED);

      const publicList = await request(app.getHttpServer()).get('/ships');
      expect(publicList.body.total).toBe(0);

      const publicDetail = await request(app.getHttpServer()).get(
        `/ships/${created.id}`,
      );
      expect(publicDetail.status).toBe(404);

      const reopened = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ status: ShipStatus.OPEN });
      expect(reopened.status).toBe(200);
      expect(reopened.body.status).toBe(ShipStatus.OPEN);
    });

    it('does not allow reopening a cancelled ship', async () => {
      const created = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${created.id}`).expect(200);

      const res = await ownerAgent
        .patch(`/ships/${created.id}`)
        .send({ status: ShipStatus.OPEN });
      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /ships/:id', () => {
    it('soft-cancels a ship listing for its owner', async () => {
      const created = await createShip(ownerAgent);

      const res = await ownerAgent.delete(`/ships/${created.id}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(created.id);
      expect(res.body.status).toBe(ShipStatus.CANCELLED);
    });

    it('is idempotent for an already cancelled ship', async () => {
      const created = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${created.id}`).expect(200);

      const res = await ownerAgent.delete(`/ships/${created.id}`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe(ShipStatus.CANCELLED);
    });

    it('rejects a non-owner with 403', async () => {
      const created = await createShip(ownerAgent);
      const res = await otherAgent.delete(`/ships/${created.id}`);
      expect(res.status).toBe(403);
    });

    it.each([Role.CARGO_OWNER, Role.BROKER])(
      'rejects role=%s with 403',
      async (role) => {
        const created = await createShip(ownerAgent);
        const agent = role === Role.CARGO_OWNER ? cargoAgent : brokerAgent;
        const res = await agent.delete(`/ships/${created.id}`);
        expect(res.status).toBe(403);
      },
    );

    it('rejects anonymous requests with 401', async () => {
      const created = await createShip(ownerAgent);
      const res = await request(app.getHttpServer()).delete(
        `/ships/${created.id}`,
      );
      expect(res.status).toBe(401);
    });
  });

  describe('GET /ships?owner=me', () => {
    it('requires authentication', async () => {
      const res = await request(app.getHttpServer()).get('/ships?owner=me');
      expect(res.status).toBe(401);
    });

    it('returns only the requester listings including non-OPEN ones', async () => {
      await createShip(ownerAgent);
      const cancelled = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${cancelled.id}`).expect(200);
      await createShip(otherAgent);

      const res = await ownerAgent.get('/ships?owner=me');

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(res.body.data.every((ship: any) => ship.ownerId === ownerId)).toBe(
        true,
      );
      expect(res.body.data.map((ship: any) => ship.status).sort()).toEqual([
        ShipStatus.CANCELLED,
        ShipStatus.OPEN,
      ]);
    });

    it('supports an explicit status filter alongside owner=me', async () => {
      await createShip(ownerAgent);
      const cancelled = await createShip(ownerAgent);
      await ownerAgent.delete(`/ships/${cancelled.id}`).expect(200);

      const res = await ownerAgent.get(
        `/ships?owner=me&status=${ShipStatus.CANCELLED}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].id).toBe(cancelled.id);
    });
  });
});
