import { readFile } from "node:fs/promises";
import { generateDrizzleJson, generateMigration } from "drizzle-kit/api";
import { expect, test } from "vitest";
import * as schema from "./schema.ts";

async function readMeta(name: string) {
  const url = new URL(`../migrations/meta/${name}`, import.meta.url);
  return JSON.parse(await readFile(url, "utf8"));
}

// If this fails, run `pnpm db:generate` and commit the files it creates.
test("the migrations include every schema change", async () => {
  const { entries } = await readMeta("_journal.json");
  const prefix = String(entries.at(-1).idx).padStart(4, "0");
  const migrated = await readMeta(`${prefix}_snapshot.json`);
  const current = generateDrizzleJson(
    schema,
    migrated.id,
    undefined,
    "snake_case",
  );
  expect(await generateMigration(migrated, current)).toEqual([]);
});
