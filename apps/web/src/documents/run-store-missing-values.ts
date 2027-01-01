import { db } from "@acme/db/client";
import { storeMissingValues } from "./store-missing-values";

// pnpm with-env jiti src/documents/run-store-missing-values.ts          only looks
// pnpm with-env jiti src/documents/run-store-missing-values.ts --store  stores them
const isTrial = !process.argv.includes("--store");
try {
  const { empty, failed, skipped, written } = await storeMissingValues(db, {
    isTrial,
  });
  console.log(isTrial ? "Nothing was stored. It would be:" : "Stored:");
  console.log(
    `  ${written + empty} filled (${written} with text or blocks, ${empty} empty)`,
  );
  console.log(`  ${skipped} skipped, because they have a value`);
  console.log(`  ${failed.length} failed, and were left as they are`);
  for (const { documentId, reason } of failed)
    console.log(`    ${documentId}: ${reason}`);
  if (failed.length) process.exitCode = 1;
} finally {
  await db.$client.end();
}
