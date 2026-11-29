import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { AppModule } from '../app.module.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { seedPorts, seedAuctions } from '../../prisma/seed.js';
import { CargoStatus, CargoType, Role, ShipStatus, ShipType } from '@prisma/client';

const DAY_MS = 24 * 60 * 60 * 1000;

describe('Auctions seed (e2e)', () => {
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
  });

  afterAll(async () => {
    await prisma.cargo.deleteMany();
    await prisma.ship.deleteMany();
    await app.close();
  });

  it('seeds OPEN auctions with a 7-day floor for past-dated listings and stays idempotent', async () => {
    const cargoOwner = await prisma.user.create({
      data: {
        email: 'cargo-owner@test.dev',
        username: 'cargoowner',
        passwordHash: 'seed-hash',
        role: Role.CARGO_OWNER,
      },
    });
    const shipOwner = await prisma.user.create({
      data: {
        email: 'ship-owner@test.dev',
        username: 'shipowner',
        passwordHash: 'seed-hash',
        role: Role.SHIP_OWNER,
      },
    });

    const ports = await prisma.port.findMany({
      orderBy: { name: 'asc' },
      take: 2,
    });

    await prisma.cargo.create({
      data: {
        ownerId: cargoOwner.id,
        weight: '1250.500',
        type: CargoType.BULK,
        presentPortId: ports[0].id,
        destinationPortId: ports[1].id,
        arrivalDate: new Date(Date.now() - DAY_MS),
        status: CargoStatus.OPEN,
        description: 'Past-dated steel coils',
      },
    });

    await prisma.ship.create({
      data: {
        ownerId: shipOwner.id,
        grossTonne: '4200.000',
        deadWeight: '6500.000',
        imo: '9356821',
        type: ShipType.BULK_CARRIER,
        presentPortId: ports[0].id,
        destinationPortId: ports[1].id,
        departureDate: new Date(Date.now() - DAY_MS),
        availableSpace: '3200.000',
        price: '18.50',
        status: ShipStatus.OPEN,
      },
    });

    await seedAuctions(prisma);

    const auctions = await prisma.auction.findMany();
    expect(auctions).toHaveLength(2);
    expect(auctions.every((a) => a.status === 'OPEN')).toBe(true);
    expect(
      auctions.every((a) => a.endsAt.getTime() >= Date.now() + 7 * 24 * 60 * 60 * 1000 - 5000),
    ).toBe(true);

    await seedAuctions(prisma);
    expect(await prisma.auction.count()).toBe(2); // idempotent
  });
});
