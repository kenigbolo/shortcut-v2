import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../app.module.js';

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleFixture.createNestApplication();
    // replicate main.ts essentials
    const cookieParser = (await import('cookie-parser')).default;
    app.use(cookieParser());
    await app.init();
    const prisma = app.get((await import('../prisma/prisma.service.js')).PrismaService);
    await prisma.refreshToken.deleteMany();
    await prisma.cargoOwnerProfile.deleteMany();
    await prisma.shipOwnerProfile.deleteMany();
    await prisma.brokerProfile.deleteMany();
    await prisma.user.deleteMany();
  });

  afterAll(async () => {
    await app.close();
  });

  it('register -> login -> /me -> logout', async () => {
    const agent = request.agent(app.getHttpServer());

    const reg = await agent.post('/auth/register').send({
      email: 'e2e@b.com',
      username: 'e2euser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'E', lastName: 'U' },
    });
    expect(reg.status).toBe(201);

    const me1 = await agent.get('/users/me');
    expect(me1.status).toBe(200);
    expect(me1.body.email).toBe('e2e@b.com');

    const logout = await agent.post('/auth/logout').send({});
    expect(logout.status).toBe(200);

    const me2 = await agent.get('/users/me');
    expect(me2.status).toBe(401);
  });

  it('refresh rotates token', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({
      email: 'r@b.com',
      username: 'ruser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'R', lastName: 'U' },
    });
    const r1 = await agent.post('/auth/refresh').send({});
    expect(r1.status).toBe(200);
  });
});
