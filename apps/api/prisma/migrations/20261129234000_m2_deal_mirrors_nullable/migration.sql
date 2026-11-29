-- Deal listing mirrors become optional again: a deal mirrors exactly one set
-- of listing FKs (cargoId xor shipId), enforced in the app layer, not the DB.

ALTER TABLE "Deal" ALTER COLUMN "cargoId" DROP NOT NULL;

ALTER TABLE "Deal" ALTER COLUMN "shipId" DROP NOT NULL;
