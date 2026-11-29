import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { CargoStatus, CargoType, Role } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seedPorts } from '../../prisma/seed.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Cargos (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  let ownerAgent: any;
  let otherAgent: any;
  let shipAgent: any;

  let ownerId: string;
  let otherId: string;

  let portA: { id: string; name: string };
  let portB: { id: string; name: string };
  let portC: { id: string; name: string };

  const futureDate = (days = 7) =>
    new Date(Date.now() + days * DAY_MS).toISOString();
  const pastDate = () => new Date(Date.now() - DAY_MS).toISOString();

  const validCargo = (overrides: Record<string, unknown> = {}) => ({
    weight: '1250.5',
    volume: '980',
    density: '1.276',
    type: CargoType.BULK,
    presentPortId: portA.id,
    destinationPortId: portB.id,
    arrivalDate: futureDate(),
    description: 'Steel coils',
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

  async function createCargo(
    agent: any,
    overrides: Record<string, unknown> = {},
  ) {
    const res = await agent.post('/cargos').send(validCargo(overrides));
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

    // Start from a known state. Children first so RESTRICT port FKs are clear.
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
    shipAgent = request.agent(app.getHttpServer());

    ownerId = await register(
      ownerAgent,
      'cargo-owner@test.dev',
      'cargoowner',
      Role.CARGO_OWNER,
    );
    otherId = await register(
      otherAgent,
      'cargo-other@test.dev',
      'cargoother',
      Role.CARGO_OWNER,
    );
    await register(
      shipAgent,
      'ship-owner@test.dev',
      'shipowner',
      Role.SHIP_OWNER,
    );
  });

  beforeEach(async () => {
    await prisma.matchScore.deleteMany();
    await prisma.cargo.deleteMany();
  });

  afterAll(async () => {
    await prisma.matchScore.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await app.close();
  });

  describe('POST /cargos', () => {
    it('creates a cargo listing for a cargo owner', async () => {
      const res = await ownerAgent.post('/cargos').send(validCargo());

      expect(res.status).toBe(201);
      expect(res.body.id).toBeTruthy();
      expect(res.body.ownerId).toBe(ownerId);
      expect(res.body.weight).toBe('1250.5');
      expect(res.body.volume).toBe('980');
      expect(res.body.density).toBe('1.276');
      expect(res.body.type).toBe(CargoType.BULK);
      expect(res.body.status).toBe(CargoStatus.OPEN);
      expect(res.body.description).toBe('Steel coils');
      expect(res.body.presentPort).toEqual({
        id: portA.id,
        name: portA.name,
        country: expect.any(String),
      });
      expect(res.body.destinationPort.id).toBe(portB.id);
      expect(new Date(res.body.arrivalDate).getTime()).toBeGreaterThan(
        Date.now(),
      );
      expect(res.body.createdAt).toBeTruthy();
      expect(res.body.updatedAt).toBeTruthy();
    });

    it('rejects a ship owner with 403', async () => {
      const res = await shipAgent.post('/cargos').send(validCargo());
      expect(res.status).toBe(403);
    });

    it('rejects anonymous requests with 401', async () => {
      const res = await request(app.getHttpServer())
        .post('/cargos')
        .send(validCargo());
      expect(res.status).toBe(401);
    });

    it('rejects an unknown present port with 400', async () => {
      const res = await ownerAgent
        .post('/cargos')
        .send(validCargo({ presentPortId: 'does-not-exist' }));
      expect(res.status).toBe(400);
    });

    it('rejects an unknown destination port with 400', async () => {
      const res = await ownerAgent
        .post('/cargos')
        .send(validCargo({ destinationPortId: 'does-not-exist' }));
      expect(res.status).toBe(400);
    });

    it('rejects a past arrival date with 400', async () => {
      const res = await ownerAgent
        .post('/cargos')
        .send(validCargo({ arrivalDate: pastDate() }));
      expect(res.status).toBe(400);
    });

    it('rejects an unknown field with 400', async () => {
      const res = await ownerAgent
        .post('/cargos')
        .send(validCargo({ ownerId: 'someone-else' }));
      expect(res.status).toBe(400);
    });

    it('rejects missing required fields with 400', async () => {
      const res = await ownerAgent
        .post('/cargos')
        .send({ type: CargoType.BULK });
      expect(res.status).toBe(400);
    });

    it.each(['0', '-1', 'not-a-number'])(
      'rejects weight=%j with 400',
      async (weight) => {
        const res = await ownerAgent
          .post('/cargos')
          .send(validCargo({ weight }));
        expect(res.status).toBe(400);
      },
    );

    it('rejects a description longer than 2000 characters', async () => {
      const res = await ownerAgent
        .post('/cargos')
        .send(validCargo({ description: 'x'.repeat(2001) }));
      expect(res.status).toBe(400);
    });
  });

  describe('GET /cargos', () => {
    it('returns the paginated envelope and only OPEN listings by default', async () => {
      await createCargo(ownerAgent);
      const cancelled = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${cancelled.id}`).expect(200);

      const res = await request(app.getHttpServer()).get('/cargos');

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ page: 1, limit: 20, total: 1 });
      expect(Array.isArray(res.body.data)).toBe(true);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].status).toBe(CargoStatus.OPEN);
      expect(res.body.data[0].presentPort.name).toBe(portA.name);
    });

    it('filters by present port', async () => {
      await createCargo(ownerAgent, { presentPortId: portA.id });
      await createCargo(ownerAgent, { presentPortId: portC.id });

      const res = await request(app.getHttpServer()).get(
        `/cargos?presentPort=${portA.id}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].presentPort.id).toBe(portA.id);
    });

    it('filters by port name as well as id', async () => {
      await createCargo(ownerAgent, { presentPortId: portA.id });
      await createCargo(ownerAgent, { presentPortId: portC.id });

      const res = await request(app.getHttpServer()).get(
        `/cargos?presentPort=${encodeURIComponent(portC.name)}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].presentPort.id).toBe(portC.id);
    });

    it('filters by destination port', async () => {
      await createCargo(ownerAgent, { destinationPortId: portB.id });
      await createCargo(ownerAgent, { destinationPortId: portC.id });

      const res = await request(app.getHttpServer()).get(
        `/cargos?destinationPort=${portC.id}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].destinationPort.id).toBe(portC.id);
    });

    it('filters by cargo type', async () => {
      await createCargo(ownerAgent, { type: CargoType.BULK });
      await createCargo(ownerAgent, { type: CargoType.LIQUID });

      const res = await request(app.getHttpServer()).get(
        `/cargos?type=${CargoType.LIQUID}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].type).toBe(CargoType.LIQUID);
    });

    it('filters by status without leaking non-OPEN listings anonymously', async () => {
      await createCargo(ownerAgent);
      const cancelled = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${cancelled.id}`).expect(200);

      const openRes = await request(app.getHttpServer()).get(
        `/cargos?status=${CargoStatus.OPEN}`,
      );
      expect(openRes.status).toBe(200);
      expect(openRes.body.total).toBe(1);

      const cancelledRes = await request(app.getHttpServer()).get(
        `/cargos?status=${CargoStatus.CANCELLED}`,
      );
      expect(cancelledRes.status).toBe(200);
      expect(cancelledRes.body.total).toBe(0);
      expect(cancelledRes.body.data).toEqual([]);
    });

    it('filters by weight range', async () => {
      await createCargo(ownerAgent, { weight: '100' });
      await createCargo(ownerAgent, { weight: '1000' });

      const min = await request(app.getHttpServer()).get(
        '/cargos?minWeight=500',
      );
      expect(min.status).toBe(200);
      expect(min.body.total).toBe(1);
      expect(min.body.data[0].weight).toBe('1000');

      const max = await request(app.getHttpServer()).get(
        '/cargos?maxWeight=500',
      );
      expect(max.status).toBe(200);
      expect(max.body.total).toBe(1);
      expect(max.body.data[0].weight).toBe('100');
    });

    it('filters by arrival date range', async () => {
      await createCargo(ownerAgent, { arrivalDate: futureDate(2) });
      await createCargo(ownerAgent, { arrivalDate: futureDate(40) });

      const from = await request(app.getHttpServer()).get(
        `/cargos?fromDate=${encodeURIComponent(futureDate(10))}`,
      );
      expect(from.status).toBe(200);
      expect(from.body.total).toBe(1);

      const to = await request(app.getHttpServer()).get(
        `/cargos?toDate=${encodeURIComponent(futureDate(10))}`,
      );
      expect(to.status).toBe(200);
      expect(to.body.total).toBe(1);
    });

    it('paginates results', async () => {
      await createCargo(ownerAgent);
      await createCargo(ownerAgent);
      await createCargo(ownerAgent);

      const page1 = await request(app.getHttpServer()).get(
        '/cargos?page=1&limit=2',
      );
      expect(page1.status).toBe(200);
      expect(page1.body.data).toHaveLength(2);
      expect(page1.body.total).toBe(3);
      expect(page1.body.page).toBe(1);
      expect(page1.body.limit).toBe(2);

      const page2 = await request(app.getHttpServer()).get(
        '/cargos?page=2&limit=2',
      );
      expect(page2.status).toBe(200);
      expect(page2.body.data).toHaveLength(1);
    });

    it('rejects unknown query parameters', async () => {
      const res = await request(app.getHttpServer()).get('/cargos?foo=bar');
      expect(res.status).toBe(400);
    });

    it.each(['0', '101', 'abc'])('rejects limit=%j with 400', async (limit) => {
      const res = await request(app.getHttpServer()).get(
        `/cargos?limit=${limit}`,
      );
      expect(res.status).toBe(400);
    });

    it('rejects an invalid type filter with 400', async () => {
      const res = await request(app.getHttpServer()).get('/cargos?type=NOPE');
      expect(res.status).toBe(400);
    });

    it('rejects an invalid weight filter with 400', async () => {
      const res = await request(app.getHttpServer()).get(
        '/cargos?minWeight=abc',
      );
      expect(res.status).toBe(400);
    });
  });

  describe('GET /cargos/:id', () => {
    it('returns public detail with ports and the owner username', async () => {
      const created = await createCargo(ownerAgent);

      const res = await request(app.getHttpServer()).get(
        `/cargos/${created.id}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(created.id);
      expect(res.body.ownerId).toBe(ownerId);
      expect(res.body.owner).toEqual({ id: ownerId, username: 'cargoowner' });
      expect(res.body.presentPort).toEqual({
        id: portA.id,
        name: portA.name,
        country: expect.any(String),
      });
      expect(res.body.destinationPort.id).toBe(portB.id);
    });

    it('returns 404 for a missing cargo', async () => {
      const res = await request(app.getHttpServer()).get('/cargos/nope');
      expect(res.status).toBe(404);
    });

    it('returns 404 for a cancelled cargo to anonymous and non-owner users', async () => {
      const created = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${created.id}`).expect(200);

      const anonymous = await request(app.getHttpServer()).get(
        `/cargos/${created.id}`,
      );
      expect(anonymous.status).toBe(404);

      const nonOwner = await otherAgent.get(`/cargos/${created.id}`);
      expect(nonOwner.status).toBe(404);
    });

    it('lets the owner read their own cancelled cargo', async () => {
      const created = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${created.id}`).expect(200);

      const res = await ownerAgent.get(`/cargos/${created.id}`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe(CargoStatus.CANCELLED);
    });
  });

  describe('PATCH /cargos/:id', () => {
    it('updates a cargo listing for its owner', async () => {
      const created = await createCargo(ownerAgent);

      const res = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ weight: '2000', description: 'Updated' });

      expect(res.status).toBe(200);
      expect(res.body.weight).toBe('2000');
      expect(res.body.description).toBe('Updated');
    });

    it('rejects a non-owner cargo owner with 403', async () => {
      const created = await createCargo(ownerAgent);
      const res = await otherAgent
        .patch(`/cargos/${created.id}`)
        .send({ description: 'Hijacked' });
      expect(res.status).toBe(403);
    });

    it('rejects a ship owner with 403', async () => {
      const created = await createCargo(ownerAgent);
      const res = await shipAgent
        .patch(`/cargos/${created.id}`)
        .send({ description: 'Hijacked' });
      expect(res.status).toBe(403);
    });

    it('rejects anonymous requests with 401', async () => {
      const created = await createCargo(ownerAgent);
      const res = await request(app.getHttpServer())
        .patch(`/cargos/${created.id}`)
        .send({ description: 'Hijacked' });
      expect(res.status).toBe(401);
    });

    it('rejects an unknown field with 400', async () => {
      const created = await createCargo(ownerAgent);
      const res = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ ownerId: otherId });
      expect(res.status).toBe(400);
    });

    it('rejects an unknown port with 400', async () => {
      const created = await createCargo(ownerAgent);
      const res = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ destinationPortId: 'does-not-exist' });
      expect(res.status).toBe(400);
    });

    it('rejects nulling a required field with 400', async () => {
      const created = await createCargo(ownerAgent);
      const res = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ weight: null });
      expect(res.status).toBe(400);
    });

    it('allows editing an arrival date into the past (no date revalidation)', async () => {
      const created = await createCargo(ownerAgent);
      const res = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ arrivalDate: pastDate() });
      expect(res.status).toBe(200);
      expect(new Date(res.body.arrivalDate).getTime()).toBeLessThan(Date.now());
    });

    it('toggles OPEN to CLOSED and hides it from public browse', async () => {
      const created = await createCargo(ownerAgent);

      const closed = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ status: CargoStatus.CLOSED });
      expect(closed.status).toBe(200);
      expect(closed.body.status).toBe(CargoStatus.CLOSED);

      const publicList = await request(app.getHttpServer()).get('/cargos');
      expect(publicList.body.total).toBe(0);

      const publicDetail = await request(app.getHttpServer()).get(
        `/cargos/${created.id}`,
      );
      expect(publicDetail.status).toBe(404);

      const reopened = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ status: CargoStatus.OPEN });
      expect(reopened.status).toBe(200);
      expect(reopened.body.status).toBe(CargoStatus.OPEN);
    });

    it('does not allow reopening a cancelled cargo', async () => {
      const created = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${created.id}`).expect(200);

      const res = await ownerAgent
        .patch(`/cargos/${created.id}`)
        .send({ status: CargoStatus.OPEN });
      expect(res.status).toBe(400);
    });
  });

  describe('DELETE /cargos/:id', () => {
    it('soft-cancels a cargo listing for its owner', async () => {
      const created = await createCargo(ownerAgent);

      const res = await ownerAgent.delete(`/cargos/${created.id}`);

      expect(res.status).toBe(200);
      expect(res.body.id).toBe(created.id);
      expect(res.body.status).toBe(CargoStatus.CANCELLED);
    });

    it('is idempotent for an already cancelled cargo', async () => {
      const created = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${created.id}`).expect(200);

      const res = await ownerAgent.delete(`/cargos/${created.id}`);
      expect(res.status).toBe(200);
      expect(res.body.status).toBe(CargoStatus.CANCELLED);
    });

    it('rejects a non-owner with 403', async () => {
      const created = await createCargo(ownerAgent);
      const res = await otherAgent.delete(`/cargos/${created.id}`);
      expect(res.status).toBe(403);
    });

    it('rejects a ship owner with 403', async () => {
      const created = await createCargo(ownerAgent);
      const res = await shipAgent.delete(`/cargos/${created.id}`);
      expect(res.status).toBe(403);
    });

    it('rejects anonymous requests with 401', async () => {
      const created = await createCargo(ownerAgent);
      const res = await request(app.getHttpServer()).delete(
        `/cargos/${created.id}`,
      );
      expect(res.status).toBe(401);
    });
  });

  describe('GET /cargos?owner=me', () => {
    it('requires authentication', async () => {
      const res = await request(app.getHttpServer()).get('/cargos?owner=me');
      expect(res.status).toBe(401);
    });

    it('returns only the requester listings including non-OPEN ones', async () => {
      await createCargo(ownerAgent);
      const cancelled = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${cancelled.id}`).expect(200);
      await createCargo(otherAgent);

      const res = await ownerAgent.get('/cargos?owner=me');

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(2);
      expect(
        res.body.data.every((cargo: any) => cargo.ownerId === ownerId),
      ).toBe(true);
      expect(res.body.data.map((cargo: any) => cargo.status).sort()).toEqual([
        CargoStatus.CANCELLED,
        CargoStatus.OPEN,
      ]);
    });

    it('supports an explicit status filter alongside owner=me', async () => {
      await createCargo(ownerAgent);
      const cancelled = await createCargo(ownerAgent);
      await ownerAgent.delete(`/cargos/${cancelled.id}`).expect(200);

      const res = await ownerAgent.get(
        `/cargos?owner=me&status=${CargoStatus.CANCELLED}`,
      );

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(1);
      expect(res.body.data[0].id).toBe(cancelled.id);
    });
  });
});
