import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ports as seededPorts, seedPorts } from '../../prisma/seed.js';

const SEEDED_COUNT = 24;

describe('Ports (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    const cookieParser = (await import('cookie-parser')).default;
    app.use(cookieParser());
    const { ValidationPipe } = await import('@nestjs/common');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, forbidNonWhitelisted: true }));
    await app.init();

    prisma = app.get(PrismaService);
    // Start from a known state so counts and idempotency assertions are deterministic.
    // Cargo/Ship reference ports with ON DELETE RESTRICT, so children go first.
    await prisma.matchScore.deleteMany();
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await prisma.port.deleteMany();
    await seedPorts(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('ships at least 20 seed ports with unique names', () => {
    expect(seededPorts.length).toBeGreaterThanOrEqual(20);
    expect(seededPorts).toHaveLength(SEEDED_COUNT);
    expect(new Set(seededPorts.map((port) => port.name)).size).toBe(seededPorts.length);
  });

  it('returns seeded ports without authentication', async () => {
    const res = await request(app.getHttpServer()).get('/ports');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThanOrEqual(20);
    // Default page size is 20, even though the seed holds 24 ports.
    expect(res.body).toHaveLength(20);
  });

  it('returns a valid latitude and longitude for every port', async () => {
    const res = await request(app.getHttpServer()).get('/ports?limit=100');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(SEEDED_COUNT);

    for (const port of res.body) {
      expect(typeof port.lat).toBe('number');
      expect(typeof port.lon).toBe('number');
      expect(port.lat).toBeGreaterThanOrEqual(-90);
      expect(port.lat).toBeLessThanOrEqual(90);
      expect(port.lon).toBeGreaterThanOrEqual(-180);
      expect(port.lon).toBeLessThanOrEqual(180);
    }
  });

  it('paginates results', async () => {
    const res = await request(app.getHttpServer()).get('/ports?page=1&limit=5');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(5);
  });

  it('is idempotent: seeding twice keeps the port count at 24', async () => {
    await seedPorts(prisma);
    await seedPorts(prisma);

    expect(await prisma.port.count()).toBe(SEEDED_COUNT);
  });

  it('rejects unknown query parameters', async () => {
    const res = await request(app.getHttpServer()).get('/ports?foo=bar');
    expect(res.status).toBe(400);
  });

  describe('limit bounds', () => {
    it.each([0, -1, 101])('rejects limit=%s with 400', async (limit) => {
      const res = await request(app.getHttpServer()).get(`/ports?limit=${limit}`);
      expect(res.status).toBe(400);
    });

    it('accepts the maximum limit of 100', async () => {
      const res = await request(app.getHttpServer()).get('/ports?limit=100');
      expect(res.status).toBe(200);
    });
  });

  describe('page/skip/offset bounds', () => {
    it.each([
      ['page', 0],
      ['page', 10001],
      ['skip', -1],
      ['skip', 10001],
      ['offset', -1],
      ['offset', 10001],
    ])('rejects %s=%s with 400', async (param, value) => {
      const res = await request(app.getHttpServer()).get(`/ports?${param}=${value}`);
      expect(res.status).toBe(400);
    });

    it.each([
      ['page', 10000],
      ['skip', 10000],
      ['offset', 10000],
    ])('accepts %s=%s at the upper bound', async (param, value) => {
      const res = await request(app.getHttpServer()).get(`/ports?${param}=${value}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(0);
    });
  });

  describe('numeric coercion', () => {
    it.each(['true', 'false', 'abc', '1.5', '20abc', ''])(
      'rejects non-integer limit=%j with 400',
      async (limit) => {
        const res = await request(app.getHttpServer()).get(`/ports?limit=${limit}`);
        expect(res.status).toBe(400);
      },
    );

    it('rejects boolean page=true with 400', async () => {
      const res = await request(app.getHttpServer()).get('/ports?page=true');
      expect(res.status).toBe(400);
    });
  });
});
