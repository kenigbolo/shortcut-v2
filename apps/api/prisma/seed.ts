import { pathToFileURL } from 'node:url';
import { PrismaClient } from '@prisma/client';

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

const isEntrypoint =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isEntrypoint) {
  const prisma = new PrismaClient();
  seedPorts(prisma)
    .catch((e) => {
      console.error(e);
      process.exit(1);
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
