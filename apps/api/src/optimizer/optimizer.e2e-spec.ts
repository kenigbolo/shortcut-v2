import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import cookieParser from 'cookie-parser';
import { CargoType, Role, ShipType } from '@prisma/client';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seedPorts } from '../../prisma/seed.js';
import { OptimizerClient } from './optimizer.client.js';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Optimizer matches (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  const scoreBatch = vi.fn();

  let cargoOwnerId: string;
  let shipOwnerId: string;
  let portA: { id: string; name: string };
  let portB: { id: string; name: string };
  let cargoOwnerAgent: any;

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

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(OptimizerClient)
      .useValue({ scoreBatch })
      .compile();

    app = moduleFixture.createNestApplication();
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
    const shipOwnerAgent = request.agent(app.getHttpServer());

    cargoOwnerId = await register(
      cargoOwnerAgent,
      'opt-cargo@test.dev',
      'optcargoowner',
      Role.CARGO_OWNER,
    );
    shipOwnerId = await register(
      shipOwnerAgent,
      'opt-ship@test.dev',
      'optshipowner',
      Role.SHIP_OWNER,
    );
  });

  afterAll(async () => {
    await prisma.matchScore.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await app.close();
  });

  beforeEach(async () => {
    scoreBatch.mockReset();
    await prisma.matchScore.deleteMany();
    await prisma.auction.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
  });

  async function createCargo(overrides: Record<string, unknown> = {}) {
    return prisma.cargo.create({
      data: {
        ownerId: cargoOwnerId,
        weight: '1000.000',
        type: CargoType.BULK,
        presentPortId: portA.id,
        destinationPortId: portB.id,
        arrivalDate: new Date(Date.now() + 7 * DAY_MS),
        status: 'OPEN',
        ...overrides,
      },
      include: { presentPort: true, destinationPort: true },
    });
  }

  async function createShip(overrides: Record<string, unknown> = {}) {
    return prisma.ship.create({
      data: {
        ownerId: shipOwnerId,
        grossTonne: '5000.000',
        deadWeight: '8000.000',
        type: ShipType.BULK_CARRIER,
        presentPortId: portA.id,
        destinationPortId: portB.id,
        departureDate: new Date(Date.now() + 7 * DAY_MS),
        availableSpace: '5000.000',
        status: 'OPEN',
        ...overrides,
      },
      include: { presentPort: true, destinationPort: true },
    });
  }

  it('returns ranked cargo matches with score fields and explanation', async () => {
    const cargo = await createCargo();
    const shipA = await createShip({ availableSpace: '1200.000' });
    const shipB = await createShip({ availableSpace: '3000.000' });

    scoreBatch.mockResolvedValue([
      {
        cargoId: cargo.id,
        shipId: shipB.id,
        utilizationPct: 33.3,
        ballastNm: 10,
        co2KgPerTonneMile: 0.02,
        suggestedSpeedKnots: 14,
        confidence: 0.7,
        explanation: 'best fit',
      },
      {
        cargoId: cargo.id,
        shipId: shipA.id,
        utilizationPct: 83.3,
        ballastNm: 10,
        co2KgPerTonneMile: 0.01,
        suggestedSpeedKnots: 13,
        confidence: 0.8,
        explanation: 'smaller ship',
      },
    ]);

    const res = await request(app.getHttpServer()).get(
      `/cargos/${cargo.id}/matches`,
    );

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    // ranked as returned by optimizer (best-first)
    expect(res.body[0].ship.id).toBe(shipB.id);
    expect(res.body[0].score).toMatchObject({
      utilizationPct: 33.3,
      ballastNm: 10,
      co2KgPerTonneMile: 0.02,
      suggestedSpeedKnots: 14,
      confidence: 0.7,
      explanation: 'best fit',
    });
    expect(res.body[0].score.computedAt).toBeTruthy();
    expect(res.body[1].ship.id).toBe(shipA.id);
    expect(res.body[1].score.explanation).toBe('smaller ship');

    // persisted
    const stored = await prisma.matchScore.findMany({ where: { cargoId: cargo.id } });
    expect(stored).toHaveLength(2);
    const storedB = stored.find((s) => s.shipId === shipB.id);
    expect(storedB?.ballastAvoided).toBe(10); // mapped from ballastNm
  });

  it('falls back to pending scores when optimizer throws', async () => {
    const cargo = await createCargo();
    await createShip({ availableSpace: '1200.000' });
    scoreBatch.mockRejectedValue(new Error('optimizer down'));

    const res = await request(app.getHttpServer()).get(
      `/cargos/${cargo.id}/matches`,
    );

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].ship).toBeTruthy();
    expect(res.body[0].score).toBeNull();
  });

  it('returns 404 for missing listing', async () => {
    const res = await request(app.getHttpServer()).get(
      '/cargos/does-not-exist/matches',
    );
    expect(res.status).toBe(404);
  });

  it('hides matches for non-OPEN listings from non-owners but allows owner', async () => {
    const cargo = await createCargo({ status: 'CLOSED' });
    const ship = await createShip({ availableSpace: '1200.000' });
    scoreBatch.mockResolvedValue([
      {
        cargoId: cargo.id,
        shipId: ship.id,
        utilizationPct: 50,
        ballastNm: 1,
        co2KgPerTonneMile: 0.01,
        suggestedSpeedKnots: 12,
        confidence: 0.5,
        explanation: 'ok',
      },
    ]);

    const anon = await request(app.getHttpServer()).get(
      `/cargos/${cargo.id}/matches`,
    );
    expect(anon.status).toBe(404);

    const owner = await cargoOwnerAgent.get(`/cargos/${cargo.id}/matches`);
    expect(owner.status).toBe(200);
    expect(owner.body).toHaveLength(1);
    expect(owner.body[0].score).toMatchObject({ explanation: 'ok' });
  });

  it('returns ranked ship matches (symmetric) and supports refresh=1', async () => {
    const ship = await createShip({ availableSpace: '5000.000' });
    const cargoA = await createCargo({ weight: '1000.000' });
    const cargoB = await createCargo({ weight: '2000.000' });

    scoreBatch.mockResolvedValue([
      {
        cargoId: cargoB.id,
        shipId: ship.id,
        utilizationPct: 40,
        ballastNm: 5,
        co2KgPerTonneMile: 0.03,
        suggestedSpeedKnots: 12,
        confidence: 0.6,
        explanation: 'bigger cargo',
      },
      {
        cargoId: cargoA.id,
        shipId: ship.id,
        utilizationPct: 20,
        ballastNm: 5,
        co2KgPerTonneMile: 0.04,
        suggestedSpeedKnots: 12,
        confidence: 0.5,
        explanation: 'smaller cargo',
      },
    ]);

    const first = await request(app.getHttpServer()).get(
      `/ships/${ship.id}/matches`,
    );
    expect(first.status).toBe(200);
    expect(first.body).toHaveLength(2);
    expect(first.body[0].cargo.id).toBe(cargoB.id);
    expect(first.body[0].score.explanation).toBe('bigger cargo');

    // second call without refresh should NOT call optimizer again
    scoreBatch.mockClear();
    const second = await request(app.getHttpServer()).get(
      `/ships/${ship.id}/matches`,
    );
    expect(second.status).toBe(200);
    expect(scoreBatch).not.toHaveBeenCalled();

    // refresh=1 forces re-score
    scoreBatch.mockResolvedValue([
      {
        cargoId: cargoA.id,
        shipId: ship.id,
        utilizationPct: 20,
        ballastNm: 5,
        co2KgPerTonneMile: 0.04,
        suggestedSpeedKnots: 12,
        confidence: 0.9,
        explanation: 'refreshed',
      },
      {
        cargoId: cargoB.id,
        shipId: ship.id,
        utilizationPct: 40,
        ballastNm: 5,
        co2KgPerTonneMile: 0.03,
        suggestedSpeedKnots: 12,
        confidence: 0.6,
        explanation: 'bigger cargo',
      },
    ]);
    const refreshed = await request(app.getHttpServer()).get(
      `/ships/${ship.id}/matches?refresh=1`,
    );
    expect(refreshed.status).toBe(200);
    expect(scoreBatch).toHaveBeenCalledTimes(1);
    expect(refreshed.body[0].cargo.id).toBe(cargoA.id);
    expect(refreshed.body[0].score.explanation).toBe('refreshed');
  });
});
