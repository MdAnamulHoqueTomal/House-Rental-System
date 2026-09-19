/**
 * One-off migration for the "rent-only Deals" change: the advance payment concept is removed and a Client pays the
 * whole agreed rent.
 *
 *   npx tsx scripts/migrate-remove-advance.ts            # dry run: reports what would change, writes nothing
 *   npx tsx scripts/migrate-remove-advance.ts --apply    # performs the changes
 *
 * What it does (idempotent — safe to run twice):
 *  1. CommissionLedger: renames `advanceAmountMinor` to `rentCollectedAmountMinor`. The amount is unchanged, so
 *     history keeps recording exactly what was really collected. Uses the raw collection because the ledger is
 *     append-only at the Mongoose layer.
 *  2. Deals still AWAITING_PAYMENT: recomputes commission and Owner payout from the agreed rent at the Deal's frozen
 *     commission rate, removes `advanceAmountMinor`, and bumps `revision` so a stale checkout cannot be replayed.
 *  3. PENDING payments of those Deals are marked EXPIRED: they were priced at the old advance and must not be
 *     retried or confirmed against the new full-rent price.
 *  4. Every other Deal only loses the obsolete `advanceAmountMinor` field. Money already collected is never rewritten.
 */
try {
  process.loadEnvFile(".env.local");
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
    throw error;
  }
}

const { env } = await import("../src/config/env");

const apply = process.argv.includes("--apply");
const productionApproved =
  env.nodeEnv === "production" &&
  process.env.ALLOW_PRODUCTION_MIGRATION === "true" &&
  process.env.MIGRATION_DATABASE === env.mongodbDb;

if (env.nodeEnv !== "development" && !productionApproved) {
  throw new Error(
    "This migration is restricted to development unless ALLOW_PRODUCTION_MIGRATION=true and MIGRATION_DATABASE exactly matches MONGODB_DB.",
  );
}

const { connectDatabase, databaseOptionsFromEnv, disconnectDatabase } = await import("../src/config/database");
const { CommissionLedgerModel } = await import("../src/models/CommissionLedger");
const { DealModel } = await import("../src/models/Deal");
const { PaymentModel } = await import("../src/models/Payment");

interface LegacyDeal {
  _id: unknown;
  status: string;
  agreedRentAmountMinor: number;
  advanceAmountMinor?: number;
  commissionRateBps: number;
  commissionAmountMinor: number;
  ownerPayoutAmountMinor: number;
}

try {
  await connectDatabase({ ...databaseOptionsFromEnv(), autoIndex: false });
  console.log(apply ? "APPLYING migration" : "DRY RUN (no changes will be written; pass --apply to migrate)");

  const legacyLedger = await CommissionLedgerModel.collection.countDocuments({
    advanceAmountMinor: { $exists: true },
  });
  console.log(`Ledger entries to rename advanceAmountMinor -> rentCollectedAmountMinor: ${legacyLedger}`);
  if (apply && legacyLedger > 0) {
    await CommissionLedgerModel.collection.updateMany(
      { advanceAmountMinor: { $exists: true } },
      { $rename: { advanceAmountMinor: "rentCollectedAmountMinor" } },
    );
  }

  const legacyDeals = await DealModel.collection.find<LegacyDeal>({ advanceAmountMinor: { $exists: true } }).toArray();
  const awaiting = legacyDeals.filter((deal) => deal.status === "AWAITING_PAYMENT" || deal.status === "NOT_STARTED");
  const settled = legacyDeals.filter((deal) => !awaiting.includes(deal));
  console.log(`Deals still awaiting payment to reprice at full rent: ${awaiting.length}`);
  console.log(`Deals only losing the obsolete advance field: ${settled.length}`);

  for (const deal of awaiting) {
    const commissionAmountMinor = Math.floor((deal.agreedRentAmountMinor * deal.commissionRateBps) / 10_000);
    const ownerPayoutAmountMinor = deal.agreedRentAmountMinor - commissionAmountMinor;
    console.log(
      `  Deal ${String(deal._id).slice(-8)}: rent ${deal.agreedRentAmountMinor} | commission ${deal.commissionAmountMinor} -> ${commissionAmountMinor} | Owner payout ${deal.ownerPayoutAmountMinor} -> ${ownerPayoutAmountMinor}`,
    );
    const pending = await PaymentModel.collection.countDocuments({ dealId: deal._id, status: "PENDING" });
    console.log(`    pending payments to expire: ${pending}`);
    if (apply) {
      await DealModel.collection.updateOne(
        { _id: deal._id as never },
        {
          $set: { commissionAmountMinor, ownerPayoutAmountMinor },
          $unset: { advanceAmountMinor: "" },
          $inc: { revision: 1 },
        },
      );
      await PaymentModel.collection.updateMany(
        { dealId: deal._id as never, status: "PENDING" },
        { $set: { status: "EXPIRED" } },
      );
    }
  }

  if (apply && settled.length > 0) {
    await DealModel.collection.updateMany(
      { _id: { $in: settled.map((deal) => deal._id as never) } },
      { $unset: { advanceAmountMinor: "" } },
    );
  }

  console.log(apply ? "Migration applied." : "Dry run complete — nothing was changed.");
} finally {
  await disconnectDatabase();
}
