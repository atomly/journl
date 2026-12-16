import { drizzle } from "drizzle-orm/postgres-js";
import { Client, escapeIdentifier } from "pg";
import postgres from "postgres";

import { dbEnv } from "./env.ts";
import * as schema from "./schema.ts";

function createPostgresClient() {
  const env = dbEnv();
  return postgres(env.POSTGRES_URL, {
    connect_timeout: 10,
    idle_timeout: 20,
    max: 1,
    prepare: false,
    ssl: env.POSTGRES_SSL ? "require" : false,
  });
}

const client = createPostgresClient();

/**
 * Open a dedicated connection and LISTEN on a channel.
 *
 * This uses `pg` because `postgres` reconnects its listeners without telling
 * the caller. Notifications sent during that gap would be lost unnoticed.
 *
 * @param channel - PostgreSQL notification channel.
 * @param receive - Called with the payload of each notification.
 * @param disconnected - Called once when the connection ends for any reason.
 *   The caller decides when to reconnect and must reread whatever it missed.
 * @returns A promise that resolves once PostgreSQL is delivering notifications.
 */
export async function listenForNotifications(
  channel: string,
  receive: (payload: string) => void,
  disconnected: () => void,
) {
  const env = dbEnv();
  const url = new URL(env.POSTGRES_LISTEN_URL);
  // Read `sslmode` in the URL as libpq and the write connection do: `require`
  // encrypts, and `verify-full` also checks the server certificate.
  url.searchParams.set("uselibpqcompat", "true");
  const listener = new Client({
    application_name: "journl_notifications",
    connectionString: url.href,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    query_timeout: 5_000,
    ssl: env.POSTGRES_LISTEN_SSL && { rejectUnauthorized: false },
  });

  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    disconnected();
    void listener.end().catch(() => {});
  };
  listener.on("error", close);
  listener.once("end", close);
  listener.on("notification", (event) => {
    if (!closed && event.channel === channel && event.payload)
      receive(event.payload);
  });

  try {
    await listener.connect();
    await listener.query(`LISTEN ${escapeIdentifier(channel)}`);
  } catch (error) {
    console.error("Could not listen for PostgreSQL notifications", {
      code: error instanceof Error && "code" in error ? error.code : undefined,
    });
    close();
    throw error;
  }
}

export const db = drizzle(client, {
  casing: "snake_case",
  schema,
});

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
