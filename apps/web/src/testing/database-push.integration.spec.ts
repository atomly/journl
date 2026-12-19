import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test, vi } from "vitest";
import { createPostgresFixture } from "./postgres";

const { client, url } = createPostgresFixture({});

async function push() {
  const { stdout } = await promisify(execFile)(
    "pnpm",
    ["exec", "drizzle-kit", "push", "--output", "json"],
    {
      cwd: fileURLToPath(new URL("../../../../packages/db", import.meta.url)),
    },
  );
  return JSON.parse(stdout.trim().split("\n").at(-1) ?? "").status;
}

test("db:push builds an empty database, then finds nothing to change", async () => {
  // The fixture always creates the enums, so start from an empty schema.
  await client.unsafe(`
    DROP SCHEMA public CASCADE;
    CREATE SCHEMA public;
    CREATE EXTENSION vector;
    CREATE SCHEMA mastra;
    CREATE TABLE mastra.mastra_threads (id text);
  `);

  vi.stubEnv("POSTGRES_URL", url);
  expect(await push()).toBe("ok");
  expect(await push()).toBe("no_changes");

  // Chats live in a schema that Drizzle doesn't know about.
  const [chats] =
    await client`SELECT to_regclass('mastra.mastra_threads') AS name`;
  expect(chats?.name).toBe("mastra.mastra_threads");
});
