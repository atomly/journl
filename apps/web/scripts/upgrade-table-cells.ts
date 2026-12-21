import { parseArgs } from "node:util";
import { db } from "@acme/db/client";
import { migrateTables } from "./migrate-tables";

const { values } = parseArgs({
  options: { apply: { default: false, type: "boolean" } },
});
try {
  const counts = await migrateTables(db, values.apply);
  process.stdout.write(
    `${values.apply ? "Updated" : "Would update"} ${JSON.stringify(counts)}\n`,
  );
} finally {
  await db.$client.end();
}
