import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../app.module.js';

describe('Users (e2e)', () => {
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

  it('returns own profile when authenticated', async () => {
    const agent = request.agent(app.getHttpServer());
    const reg = await agent.post('/auth/register').send({
      email: 'me@b.com',
      username: 'meuser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'Me', lastName: 'User', phone: '123', country: 'US', company: 'Acme' },
    });
    expect(reg.status).toBe(201);

    const res = await agent.get('/users/me');
    expect(res.status).toBe(200);
    expect(res.body.email).toBeDefined();
    expect(res.body.profile.firstName).toBe('Me');
  });

  it('updates own profile', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({
      email: 'upd@b.com',
      username: 'upduser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'Upd', lastName: 'User' },
    });
    const res = await agent.patch('/users/me/profile').send({ firstName: 'Updated' });
    expect(res.status).toBe(200);

    const me = await agent.get('/users/me');
    expect(me.body.profile.firstName).toBe('Updated');
  });

  it('forbids updating another user profile', async () => {
    const agent1 = request.agent(app.getHttpServer());
    const reg1 = await agent1.post('/auth/register').send({
      email: 'u1@b.com',
      username: 'u1user',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'U1', lastName: 'User' },
    });
    expect(reg1.status).toBe(201);

    const agent2 = request.agent(app.getHttpServer());
    const reg2 = await agent2.post('/auth/register').send({
      email: 'u2@b.com',
      username: 'u2user',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'U2', lastName: 'User' },
    });
    expect(reg2.status).toBe(201);
    const otherId = reg2.body.id;

    const res = await agent1.patch(`/users/${otherId}/profile`).send({ firstName: 'Hacked' });
    expect(res.status).toBe(403);

    const bodyRes = await agent1.patch('/users/me/profile').send({ userId: otherId, firstName: 'Hacked' });
    expect(bodyRes.status).toBe(400);
  });

  it('rejects unknown fields with 400', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({
      email: 'uf@b.com',
      username: 'ufuser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'Uf', lastName: 'User' },
    });
    const res = await agent.patch('/users/me/profile').send({ foo: 'bar' });
    expect(res.status).toBe(400);
  });

  it('public profile does not leak sensitive fields', async () => {
    const reg = await request(app.getHttpServer()).post('/auth/register').send({
      email: 'pub@b.com',
      username: 'pubuser',
      password: 'Password1!',
      role: 'SHIP_OWNER',
      profile: { firstName: 'Pub', lastName: 'User', phone: '999', country: 'NL', company: 'ShipCo', companyName: 'ShipCo Ltd', companyAddress: 'Addr' },
    });
    expect(reg.status).toBe(201);
    const id = reg.body.id;

    const res = await request(app.getHttpServer()).get(`/users/${id}`);
    expect(res.status).toBe(200);
    expect(res.body.username).toBe('pubuser');
    expect(res.body.role).toBeDefined();
    expect(res.body.verified).toBeDefined();
    expect(res.body.profile.firstName).toBe('Pub');
    expect(res.body.email).toBeUndefined();
    expect(res.body.passwordHash).toBeUndefined();
    expect(res.body.profile.phone).toBeUndefined();
  });
});
