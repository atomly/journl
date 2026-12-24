import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test, vi } from "vitest";
import { createPostgresFixture } from "./postgres";

const { client, url } = createPostgresFixture({});

const cwd = fileURLToPath(new URL("../../../../packages/db", import.meta.url));

async function push(...options: string[]) {
  const { stdout } = await promisify(execFile)(
    "pnpm",
    ["exec", "drizzle-kit", "push", "--output", "json", ...options],
    {
      cwd,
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

const legacy = createPostgresFixture({});
test("workspace backfill rolls back inconsistent ownership, retries safely and leaves the final schema clean", async () => {
  const { client, url } = legacy;
  vi.stubEnv("POSTGRES_URL", url);
  await client`CREATE EXTENSION IF NOT EXISTS vector`;
  expect(await push("--config=drizzle.workspace-expand.config.ts")).toBe("ok");
  await client`insert into "user" (id,name,email,email_verified,created_at,updated_at)
    select id,id,id || '@example.org',true,now(),now() from unnest(array['sam','pat']) id`;
  await client`insert into document (user_id) select id from "user"`;
  await client`insert into journal_reservation (user_id,document_id,date)
    select user_id,id,'2026-12-19' from document`;
  await client`insert into page (user_id,document_id,title)
    select 'pat',id,'Wrong owner' from document where user_id='sam'`;
  const fill = () =>
    promisify(execFile)("node", ["src/backfill-workspaces.ts"], { cwd });
  await expect(fill()).rejects.toThrow(/document ownership in page/);
  expect(await client`select id from workspace`).toHaveLength(0);
  expect(
    await client`select id from document where workspace_id=''`,
  ).toHaveLength(2);
  await client`delete from page where title='Wrong owner'`;
  await fill();
  await fill();
  expect(
    await client`select w.id from workspace w
    join workspace_member m on m.workspace_id=w.id and m.user_id=w.owner_id
    join journal_reservation r on r.workspace_id=w.id
    join document d on d.workspace_id=w.id and r.document_id=d.id
    where w.is_original and w.name='Personal' order by w.id`,
  ).toEqual([{ id: "pat" }, { id: "sam" }]);
  expect(await push()).toBe("ok");
  expect(await push()).toBe("no_changes");
});
