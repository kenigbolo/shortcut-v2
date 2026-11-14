import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../app.module.js';

describe('Ports (e2e)', () => {
  let app: INestApplication;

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
  });

  afterAll(async () => {
    await app.close();
  });

  it('returns seeded ports without authentication', async () => {
    const res = await request(app.getHttpServer()).get('/ports');
    expect(res.status).toBe(200);
    expect(Array.isArray(res.body)).toBe(true);
    expect(res.body.length).toBeGreaterThan(0);
  });

  it('paginates results', async () => {
    const res = await request(app.getHttpServer()).get('/ports?page=1&limit=5');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(5);
  });

  it('rejects unknown query parameters', async () => {
    const res = await request(app.getHttpServer()).get('/ports?foo=bar');
    expect(res.status).toBe(400);
  });
});
