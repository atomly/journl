import * as schema from "@acme/db/schema";
import {
  generateDrizzleJson,
  generateMigration,
} from "drizzle-kit/api-postgres";
import { isPgEnum } from "drizzle-orm/pg-core";
import type postgres from "postgres";

/** Build disposable test tables from the same Drizzle definitions used by the app. */
export async function createTestTables(
  client: ReturnType<typeof postgres>,
  tables: Record<string, unknown>,
) {
  const statements = await generateMigration(
    await generateDrizzleJson({}),
    await generateDrizzleJson({
      ...Object.fromEntries(
        Object.entries(schema).filter(([, value]) => isPgEnum(value)),
      ),
      ...tables,
    }),
  );
  await client.begin(async (tx) => {
    for (const statement of statements) await tx.unsafe(statement);
  });
}
