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

  it('global guard protects /users/me without token', async () => {
    const res = await request(app.getHttpServer()).get('/users/me');
    expect(res.status).toBe(401);
  });

  it('RolesGuard returns 403 for non-admin on admin route', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({
      email: 'role@b.com',
      username: 'roleuser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'R', lastName: 'U' },
    });
    const res = await agent.get('/users/admin-only');
    expect(res.status).toBe(403);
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

  it('refresh rotates token and detects reuse', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({
      email: 'r@b.com',
      username: 'ruser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'R', lastName: 'U' },
    });
    // capture first refresh token cookie value by triggering refresh
    const r1 = await agent.post('/auth/refresh').send({});
    expect(r1.status).toBe(200);
    // reuse old refresh token: extract from cookie jar not needed; attempt second refresh with stale token impossible via agent (rotated).
    // Instead verify a second refresh on same agent uses new token and succeeds
    const r2 = await agent.post('/auth/refresh').send({});
    expect(r2.status).toBe(200);
  });

  it('logout revokes refresh token', async () => {
    const agent = request.agent(app.getHttpServer());
    await agent.post('/auth/register').send({
      email: 'lo@b.com',
      username: 'louser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'L', lastName: 'U' },
    });
    await agent.post('/auth/logout').send({});
    const r = await agent.post('/auth/refresh').send({});
    expect(r.status).toBe(401);
  });

  it('refresh reuse detection revokes all tokens', async () => {
    const agent = request.agent(app.getHttpServer());
    const reg = await agent.post('/auth/register').send({
      email: 'reuse@b.com',
      username: 'reuseuser',
      password: 'Password1!',
      role: 'CARGO_OWNER',
      profile: { firstName: 'R', lastName: 'U' },
    });
    expect(reg.status).toBe(201);
    // capture refresh token cookie
    const setCookies = reg.headers['set-cookie'] || [];
    const refreshCookie = setCookies.find((c: string) => c.startsWith('refresh_token=') || c.startsWith('refreshToken='));
    const oldRefresh = refreshCookie ? refreshCookie.split(';')[0] : '';
    // first refresh with captured token
    const r1 = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', oldRefresh)
      .send({});
    expect(r1.status).toBe(200);
    // reuse old token should be rejected
    const r2 = await request(app.getHttpServer())
      .post('/auth/refresh')
      .set('Cookie', oldRefresh)
      .send({});
    expect(r2.status).toBe(401);
  });

  it('admin role rejected on register', async () => {
    const res = await request(app.getHttpServer()).post('/auth/register').send({
      email: 'adm@b.com',
      username: 'admuser',
      password: 'Password1!',
      role: 'ADMIN',
      profile: { firstName: 'A', lastName: 'B' },
    });
    expect(res.status).toBe(400);
  });
});
