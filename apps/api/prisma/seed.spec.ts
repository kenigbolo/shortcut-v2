import {
  CargoStatus,
  CargoType,
  Role,
  ShipStatus,
  ShipType,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { seedListings } from './seed.js';

type SeedClient = Parameters<typeof seedListings>[0];
type RecordLike = Record<string, any>;

const fixturePorts = [
  'Rotterdam',
  'Antwerp',
  'Hamburg',
  'Felixstowe',
  'Le Havre',
  'Barcelona',
  'Zeebrugge',
  'Gothenburg',
].map((name) => ({
  id: `port-${name.toLowerCase().replace(/\s+/g, '-')}`,
  name,
}));

function portId(name: string) {
  const port = fixturePorts.find((p) => p.name === name);
  if (!port) throw new Error(`Missing fixture port ${name}`);
  return port.id;
}

const byText = (a: string, b: string) => a.localeCompare(b);

/** In-memory Prisma stand-in that keeps the side effects we care about. */
function mockPrisma() {
  const users = new Map<string, RecordLike>();
  const cargoProfiles = new Map<string, RecordLike>();
  const shipProfiles = new Map<string, RecordLike>();
  const cargos = new Map<string, RecordLike>();
  const ships = new Map<string, RecordLike>();

  const makeUpsert = (
    store: Map<string, RecordLike>,
    key: (args: any) => string,
  ) =>
    vi.fn(async (args: any) => {
      const id = key(args);
      const existing = store.get(id);
      const record = existing
        ? { ...existing, ...args.update }
        : { id, ...args.create };
      store.set(id, record);
      return record;
    });

  const portFindMany = vi.fn(async (args: any) =>
    fixturePorts.filter((port) => args.where.name.in.includes(port.name)),
  );
  const userUpsert = makeUpsert(users, (args) => args.where.email);
  const cargoProfileUpsert = makeUpsert(
    cargoProfiles,
    (args) => args.where.userId,
  );
  const shipProfileUpsert = makeUpsert(
    shipProfiles,
    (args) => args.where.userId,
  );
  const cargoUpsert = makeUpsert(cargos, (args) => args.where.id);
  const shipUpsert = makeUpsert(ships, (args) => args.where.id);

  const client = {
    port: { findMany: portFindMany },
    user: { upsert: userUpsert },
    cargoOwnerProfile: { upsert: cargoProfileUpsert },
    shipOwnerProfile: { upsert: shipProfileUpsert },
    cargo: { upsert: cargoUpsert },
    ship: { upsert: shipUpsert },
  } as unknown as SeedClient;

  return {
    client,
    stores: { users, cargoProfiles, shipProfiles, cargos, ships },
    spies: { portFindMany, cargoUpsert, shipUpsert },
  };
}

describe('seedListings', () => {
  it('creates role-owned demo listings with future dates and varied types', async () => {
    const { client, stores, spies } = mockPrisma();

    await seedListings(client);

    const users = [...stores.users.values()];
    expect(users.map((user) => user.role).sort(byText)).toEqual(
      [Role.CARGO_OWNER, Role.SHIP_OWNER].sort(byText),
    );
    expect(stores.cargoProfiles.size).toBe(1);
    expect(stores.shipProfiles.size).toBe(1);

    for (const user of users) {
      expect(bcrypt.getRounds(user.passwordHash)).toBeGreaterThanOrEqual(12);
      expect(await bcrypt.compare('DemoPass1!', user.passwordHash)).toBe(true);
    }

    const cargoOwner = users.find((user) => user.role === Role.CARGO_OWNER)!;
    const shipOwner = users.find((user) => user.role === Role.SHIP_OWNER)!;

    expect([...stores.cargos.values()]).toHaveLength(3);
    expect(
      [...stores.cargos.values()].map((cargo) => cargo.type).sort(byText),
    ).toEqual(
      [CargoType.BULK, CargoType.CONTAINER, CargoType.LIQUID].sort(byText),
    );
    expect(
      [...stores.cargos.values()].every(
        (cargo) =>
          cargo.status === CargoStatus.OPEN &&
          cargo.ownerId === cargoOwner.id &&
          new Date(cargo.arrivalDate).getTime() > Date.now(),
      ),
    ).toBe(true);

    const rotterdamHamburg = stores.cargos.get('demo-cargo-rotterdam-hamburg');
    expect(rotterdamHamburg).toMatchObject({
      presentPortId: portId('Rotterdam'),
      destinationPortId: portId('Hamburg'),
      ownerId: cargoOwner.id,
    });
    expect(spies.portFindMany.mock.calls[0][0].where.name.in).toEqual(
      expect.arrayContaining(['Rotterdam', 'Hamburg']),
    );

    expect([...stores.ships.values()]).toHaveLength(3);
    expect(
      [...stores.ships.values()].map((ship) => ship.type).sort(byText),
    ).toEqual(
      [ShipType.BULK_CARRIER, ShipType.CONTAINER, ShipType.TANKER].sort(byText),
    );
    expect(
      [...stores.ships.values()].every(
        (ship) =>
          ship.status === ShipStatus.OPEN &&
          ship.ownerId === shipOwner.id &&
          new Date(ship.departureDate).getTime() > Date.now(),
      ),
    ).toBe(true);
    expect(stores.ships.get('demo-ship-antwerp-felixstowe')).toMatchObject({
      presentPortId: portId('Antwerp'),
      destinationPortId: portId('Felixstowe'),
      ownerId: shipOwner.id,
    });
  });

  it('keeps counts and credentials stable when run twice', async () => {
    const { client, stores, spies } = mockPrisma();

    await seedListings(client);
    const hashesBefore = [...stores.users.values()].map(
      (user) => user.passwordHash,
    );
    const cargoIds = spies.cargoUpsert.mock.calls.map(
      ([args]) => args.where.id,
    );
    const shipIds = spies.shipUpsert.mock.calls.map(([args]) => args.where.id);

    await seedListings(client);

    expect(stores.users.size).toBe(2);
    expect(stores.cargos.size).toBe(3);
    expect(stores.ships.size).toBe(3);
    expect([...stores.users.values()].map((user) => user.passwordHash)).toEqual(
      hashesBefore,
    );
    expect(spies.cargoUpsert).toHaveBeenCalledTimes(6);
    expect(spies.shipUpsert).toHaveBeenCalledTimes(6);
    expect(
      spies.cargoUpsert.mock.calls.slice(3).map(([args]) => args.where.id),
    ).toEqual(cargoIds);
    expect(
      spies.shipUpsert.mock.calls.slice(3).map(([args]) => args.where.id),
    ).toEqual(shipIds);
  });

  it('fails loudly if the port seed has not run', async () => {
    const { client } = mockPrisma();
    const emptyPorts = {
      ...client,
      port: { findMany: vi.fn(async () => []) },
    } as unknown as SeedClient;

    await expect(seedListings(emptyPorts)).rejects.toThrow(/seedPorts/);
  });
});
