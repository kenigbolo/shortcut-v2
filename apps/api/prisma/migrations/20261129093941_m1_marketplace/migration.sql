-- CreateEnum
CREATE TYPE "CargoType" AS ENUM ('BULK', 'GENERAL_CARGO', 'CONTAINER', 'LIQUID', 'OTHER');

-- CreateEnum
CREATE TYPE "ShipType" AS ENUM ('BULK_CARRIER', 'GENERAL_CARGO', 'CONTAINER', 'TANKER', 'OTHER');

-- CreateEnum
CREATE TYPE "CargoStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ShipStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED');

-- CreateTable
CREATE TABLE "Cargo" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "weight" DECIMAL(12,3) NOT NULL,
    "volume" DECIMAL(12,3),
    "density" DECIMAL(12,3),
    "type" "CargoType" NOT NULL DEFAULT 'BULK',
    "presentPortId" TEXT NOT NULL,
    "destinationPortId" TEXT NOT NULL,
    "arrivalDate" TIMESTAMP(3) NOT NULL,
    "status" "CargoStatus" NOT NULL DEFAULT 'OPEN',
    "description" VARCHAR(2000),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Cargo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Ship" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "grossTonne" DECIMAL(12,3) NOT NULL,
    "deadWeight" DECIMAL(12,3) NOT NULL,
    "imo" TEXT,
    "type" "ShipType" NOT NULL DEFAULT 'BULK_CARRIER',
    "presentPortId" TEXT NOT NULL,
    "destinationPortId" TEXT,
    "departureDate" TIMESTAMP(3) NOT NULL,
    "availableSpace" DECIMAL(12,3) NOT NULL,
    "price" DECIMAL(12,2),
    "status" "ShipStatus" NOT NULL DEFAULT 'OPEN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Ship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MatchScore" (
    "id" TEXT NOT NULL,
    "cargoId" TEXT NOT NULL,
    "shipId" TEXT NOT NULL,
    "utilizationPct" DOUBLE PRECISION,
    "co2KgPerTonneMile" DOUBLE PRECISION,
    "ballastAvoided" DOUBLE PRECISION,
    "suggestedSpeedKnots" DOUBLE PRECISION,
    "confidence" DOUBLE PRECISION,
    "explanation" TEXT,
    "computedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MatchScore_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Cargo_ownerId_idx" ON "Cargo"("ownerId");

-- CreateIndex
CREATE INDEX "Cargo_presentPortId_idx" ON "Cargo"("presentPortId");

-- CreateIndex
CREATE INDEX "Cargo_destinationPortId_idx" ON "Cargo"("destinationPortId");

-- CreateIndex
CREATE INDEX "Cargo_status_idx" ON "Cargo"("status");

-- CreateIndex
CREATE INDEX "Cargo_type_idx" ON "Cargo"("type");

-- CreateIndex
CREATE INDEX "Ship_ownerId_idx" ON "Ship"("ownerId");

-- CreateIndex
CREATE INDEX "Ship_presentPortId_idx" ON "Ship"("presentPortId");

-- CreateIndex
CREATE INDEX "Ship_destinationPortId_idx" ON "Ship"("destinationPortId");

-- CreateIndex
CREATE INDEX "Ship_status_idx" ON "Ship"("status");

-- CreateIndex
CREATE INDEX "Ship_type_idx" ON "Ship"("type");

-- CreateIndex
CREATE INDEX "MatchScore_cargoId_idx" ON "MatchScore"("cargoId");

-- CreateIndex
CREATE INDEX "MatchScore_shipId_idx" ON "MatchScore"("shipId");

-- CreateIndex
CREATE UNIQUE INDEX "MatchScore_cargoId_shipId_key" ON "MatchScore"("cargoId", "shipId");

-- AddForeignKey
ALTER TABLE "Cargo" ADD CONSTRAINT "Cargo_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cargo" ADD CONSTRAINT "Cargo_presentPortId_fkey" FOREIGN KEY ("presentPortId") REFERENCES "Port"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cargo" ADD CONSTRAINT "Cargo_destinationPortId_fkey" FOREIGN KEY ("destinationPortId") REFERENCES "Port"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ship" ADD CONSTRAINT "Ship_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ship" ADD CONSTRAINT "Ship_presentPortId_fkey" FOREIGN KEY ("presentPortId") REFERENCES "Port"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Ship" ADD CONSTRAINT "Ship_destinationPortId_fkey" FOREIGN KEY ("destinationPortId") REFERENCES "Port"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchScore" ADD CONSTRAINT "MatchScore_cargoId_fkey" FOREIGN KEY ("cargoId") REFERENCES "Cargo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MatchScore" ADD CONSTRAINT "MatchScore_shipId_fkey" FOREIGN KEY ("shipId") REFERENCES "Ship"("id") ON DELETE CASCADE ON UPDATE CASCADE;
