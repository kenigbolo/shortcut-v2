-- Task 6: a listing can have multiple auction rounds (seller rejection opens a
-- fresh round); one CANCELLED round must not block a new OPEN row.
DROP INDEX "Auction_cargoId_key";
DROP INDEX "Auction_shipId_key";
