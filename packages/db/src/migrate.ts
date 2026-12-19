import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { env } from "./env.ts";

// `drizzle-kit migrate` does the same, but exits without printing the database
// error when a migration fails.
const client = postgres(env.POSTGRES_URL, {
  max: 1,
  onnotice: () => undefined,
  prepare: false,
  ssl: env.POSTGRES_SSL ? "require" : false,
});

try {
  // biome-ignore lint/suspicious/noConsole: Command-line output.
  console.log(`Applying migrations to ${new URL(env.POSTGRES_URL).host}`);
  await migrate(drizzle(client), {
    migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)),
  });
  // biome-ignore lint/suspicious/noConsole: Command-line output.
  console.log("The database is up to date");
} finally {
  await client.end();
}
