-- A return can now be "taken back in good condition": it goes back into saleable stock.
ALTER TYPE "ReturnReason" ADD VALUE IF NOT EXISTS 'GOOD';

-- The cost of the goods at the time of the return, so profit can take it back for good returns.
ALTER TABLE "SaleReturnItem" ADD COLUMN "unitCostBase" DECIMAL(14,4);
