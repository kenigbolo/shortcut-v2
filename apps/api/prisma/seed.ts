import { pathToFileURL } from 'node:url';
import {
  AuctionStatus,
  CargoStatus,
  CargoType,
  PrismaClient,
  Role,
  ShipStatus,
  ShipType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';

/** European short-sea/bulk ports used for local development and tests. */
export const ports = [
  { name: 'Rotterdam', country: 'Netherlands', lat: 51.9225, lon: 4.47917 },
  { name: 'Antwerp', country: 'Belgium', lat: 51.2194, lon: 4.4025 },
  { name: 'Hamburg', country: 'Germany', lat: 53.5511, lon: 9.9937 },
  { name: 'Bremerhaven', country: 'Germany', lat: 53.5396, lon: 8.5809 },
  { name: 'Felixstowe', country: 'United Kingdom', lat: 51.95, lon: 1.35 },
  { name: 'Le Havre', country: 'France', lat: 49.4944, lon: 0.1079 },
  { name: 'Marseille', country: 'France', lat: 43.2965, lon: 5.3698 },
  { name: 'Dunkirk', country: 'France', lat: 51.0344, lon: 2.3767 },
  { name: 'Barcelona', country: 'Spain', lat: 41.35, lon: 2.15 },
  { name: 'Valencia', country: 'Spain', lat: 39.45, lon: -0.33 },
  { name: 'Bilbao', country: 'Spain', lat: 43.263, lon: -2.935 },
  { name: 'Genoa', country: 'Italy', lat: 44.4056, lon: 8.9463 },
  { name: 'Trieste', country: 'Italy', lat: 45.6495, lon: 13.7768 },
  { name: 'Piraeus', country: 'Greece', lat: 37.942, lon: 23.646 },
  { name: 'Constanta', country: 'Romania', lat: 44.1598, lon: 28.6348 },
  { name: 'Gdansk', country: 'Poland', lat: 54.352, lon: 18.6466 },
  { name: 'Gothenburg', country: 'Sweden', lat: 57.7089, lon: 11.9746 },
  { name: 'Oslo', country: 'Norway', lat: 59.9139, lon: 10.7522 },
  { name: 'Helsinki', country: 'Finland', lat: 60.1699, lon: 24.9384 },
  { name: 'Tallinn', country: 'Estonia', lat: 59.437, lon: 24.7536 },
  { name: 'Riga', country: 'Latvia', lat: 56.9496, lon: 24.1052 },
  { name: 'Klaipeda', country: 'Lithuania', lat: 55.7033, lon: 21.1443 },
  { name: 'Copenhagen', country: 'Denmark', lat: 55.6761, lon: 12.5683 },
  { name: 'Zeebrugge', country: 'Belgium', lat: 51.3333, lon: 3.2069 },
];

/**
 * Idempotent seed: `skipDuplicates` makes repeat runs a no-op because
 * `Port.name` is unique.
 */
export async function seedPorts(prisma: Pick<PrismaClient, 'port'>) {
  return prisma.port.createMany({ data: ports, skipDuplicates: true });
}

const DAY_MS = 24 * 60 * 60 * 1000;
const BCRYPT_COST = 12;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const DEMO_PASSWORD = 'DemoPass1!';
const demoListingPorts = [
  'Rotterdam',
  'Hamburg',
  'Antwerp',
  'Felixstowe',
  'Le Havre',
  'Barcelona',
  'Zeebrugge',
  'Gothenburg',
];

export type ListingSeedClient = Pick<
  PrismaClient,
  'user' | 'cargoOwnerProfile' | 'shipOwnerProfile' | 'port' | 'cargo' | 'ship'
>;

async function upsertDemoUser(
  prisma: Pick<PrismaClient, 'user'>,
  email: string,
  username: string,
  role: Role,
) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, BCRYPT_COST);
  return prisma.user.upsert({
    where: { email },
    create: { email, username, passwordHash, role, verified: true },
    // Keep credentials stable across repeat seeds; only create sets the hash.
    update: { role, verified: true },
  });
}

/**
 * Idempotent demo listings for local browsing. Users, profiles and listings
 * are upserted by stable keys, so repeat runs update rather than duplicate.
 */
export async function seedListings(prisma: ListingSeedClient) {
  const cargoOwner = await upsertDemoUser(
    prisma,
    'cargo-demo@shortcut.test',
    'cargo-demo',
    Role.CARGO_OWNER,
  );
  const cargoProfile = {
    firstName: 'Cargo',
    lastName: 'Demo',
    country: 'Netherlands',
    company: 'Shortcut Demo Freight',
  };
  await prisma.cargoOwnerProfile.upsert({
    where: { userId: cargoOwner.id },
    create: { userId: cargoOwner.id, ...cargoProfile },
    update: cargoProfile,
  });

  const shipOwner = await upsertDemoUser(
    prisma,
    'ship-demo@shortcut.test',
    'ship-demo',
    Role.SHIP_OWNER,
  );
  const shipProfile = {
    firstName: 'Ship',
    lastName: 'Demo',
    country: 'Belgium',
    company: 'Shortcut Demo Shipping',
    companyName: 'Shortcut Demo Shipping',
    companyAddress: 'Zeebrugge, Belgium',
  };
  await prisma.shipOwnerProfile.upsert({
    where: { userId: shipOwner.id },
    create: { userId: shipOwner.id, ...shipProfile },
    update: shipProfile,
  });

  const seededPorts = await prisma.port.findMany({
    where: { name: { in: demoListingPorts } },
    select: { id: true, name: true },
  });
  const portIds = new Map(seededPorts.map(({ id, name }) => [name, id]));
  const portId = (name: string) => {
    const id = portIds.get(name);
    if (!id) {
      throw new Error(
        `Port "${name}" is missing; run seedPorts before seedListings`,
      );
    }
    return id;
  };
  const inDays = (days: number) => new Date(Date.now() + days * DAY_MS);

  const cargos = [
    {
      id: 'demo-cargo-rotterdam-hamburg',
      ownerId: cargoOwner.id,
      weight: '1250.500',
      volume: '980.000',
      density: '1.276',
      type: CargoType.BULK,
      presentPortId: portId('Rotterdam'),
      destinationPortId: portId('Hamburg'),
      arrivalDate: inDays(7),
      status: CargoStatus.OPEN,
      description: 'Steel coils for German distribution',
    },
    {
      id: 'demo-cargo-antwerp-felixstowe',
      ownerId: cargoOwner.id,
      weight: '480.000',
      volume: '620.000',
      density: '0.774',
      type: CargoType.CONTAINER,
      presentPortId: portId('Antwerp'),
      destinationPortId: portId('Felixstowe'),
      arrivalDate: inDays(10),
      status: CargoStatus.OPEN,
      description: 'Containerised consumer goods',
    },
    {
      id: 'demo-cargo-lehavre-barcelona',
      ownerId: cargoOwner.id,
      weight: '800.250',
      volume: '950.000',
      density: '0.842',
      type: CargoType.LIQUID,
      presentPortId: portId('Le Havre'),
      destinationPortId: portId('Barcelona'),
      arrivalDate: inDays(14),
      status: CargoStatus.OPEN,
      description: 'Food-grade vegetable oil in flexitanks',
    },
  ];

  const ships = [
    {
      id: 'demo-ship-rotterdam-hamburg',
      ownerId: shipOwner.id,
      grossTonne: '4200.000',
      deadWeight: '6500.000',
      imo: '9356821',
      type: ShipType.BULK_CARRIER,
      presentPortId: portId('Rotterdam'),
      destinationPortId: portId('Hamburg'),
      departureDate: inDays(5),
      availableSpace: '3200.000',
      price: '18.50',
      status: ShipStatus.OPEN,
    },
    {
      id: 'demo-ship-antwerp-felixstowe',
      ownerId: shipOwner.id,
      grossTonne: '8500.000',
      deadWeight: '11000.000',
      imo: '9784523',
      type: ShipType.CONTAINER,
      presentPortId: portId('Antwerp'),
      destinationPortId: portId('Felixstowe'),
      departureDate: inDays(8),
      availableSpace: '6200.000',
      price: '24.00',
      status: ShipStatus.OPEN,
    },
    {
      id: 'demo-ship-zeebrugge-gothenburg',
      ownerId: shipOwner.id,
      grossTonne: '5600.000',
      deadWeight: '8200.000',
      imo: '9467315',
      type: ShipType.TANKER,
      presentPortId: portId('Zeebrugge'),
      destinationPortId: portId('Gothenburg'),
      departureDate: inDays(12),
      availableSpace: '4500.000',
      price: '21.75',
      status: ShipStatus.OPEN,
    },
  ];

  for (const { id, ...data } of cargos) {
    await prisma.cargo.upsert({
      where: { id },
      create: { id, ...data },
      update: data,
    });
  }
  for (const { id, ...data } of ships) {
    await prisma.ship.upsert({
      where: { id },
      create: { id, ...data },
      update: data,
    });
  }
}

/**
 * Idempotent demo auctions: one OPEN auction per OPEN listing, with a fresh
 * 7-day floor for listings whose own date has already passed.
 */
export async function seedAuctions(prisma: PrismaClient): Promise<void> {
  const openCargos = await prisma.cargo.findMany({
    where: { status: CargoStatus.OPEN },
  });
  for (const cargo of openCargos) {
    const endsAt = new Date(
      Math.max(cargo.arrivalDate.getTime(), Date.now() + SEVEN_DAYS_MS),
    );
    const existing = await prisma.auction.findUnique({
      where: { cargoId: cargo.id },
    });
    if (existing) {
      const bidCount = await prisma.bid.count({ where: { auctionId: existing.id } });
      // Refresh the deadline only while the auction is open and unwinnable.
      if (existing.status === AuctionStatus.OPEN && bidCount === 0) {
        await prisma.auction.update({
          where: { id: existing.id },
          data: { endsAt },
        });
      }
    } else {
      await prisma.auction.create({
        data: {
          id: `auction-demo-${cargo.id}`,
          cargoId: cargo.id,
          endsAt,
          status: AuctionStatus.OPEN,
        },
      });
    }
  }

  const openShips = await prisma.ship.findMany({
    where: { status: ShipStatus.OPEN },
  });
  for (const ship of openShips) {
    const endsAt = new Date(
      Math.max(ship.departureDate.getTime(), Date.now() + SEVEN_DAYS_MS),
    );
    const existing = await prisma.auction.findUnique({
      where: { shipId: ship.id },
    });
    if (existing) {
      const bidCount = await prisma.bid.count({ where: { auctionId: existing.id } });
      if (existing.status === AuctionStatus.OPEN && bidCount === 0) {
        await prisma.auction.update({
          where: { id: existing.id },
          data: { endsAt },
        });
      }
    } else {
      await prisma.auction.create({
        data: {
          id: `auction-demo-${ship.id}`,
          shipId: ship.id,
          endsAt,
          status: AuctionStatus.OPEN,
        },
      });
    }
  }
}

const isEntrypoint =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const prisma = new PrismaClient();
  seedPorts(prisma)
    .then(() => seedListings(prisma))
    .then(() => seedAuctions(prisma))
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
