import { drizzle } from "drizzle-orm/postgres-js";
import { Client, escapeIdentifier } from "pg";
import postgres from "postgres";

import { env } from "./env.ts";
import { relations } from "./relations.ts";

function createPostgresClient() {
  return postgres(env.POSTGRES_URL, {
    connect_timeout: 10,
    idle_timeout: 20,
    max: 1,
    prepare: false,
    ssl: env.POSTGRES_SSL ? "require" : false,
  });
}

const client = createPostgresClient();

/** First pause before connecting again. It doubles after each failure. */
const FIRST_RETRY_MS = 500;
const MAX_RETRY_MS = 15_000;

/**
 * Receive every notification of a channel, on a connection of its own. It
 * connects again by itself, as often as needed.
 *
 * Workaround for postgres 3.4.9 to 4.4.0: https://github.com/porsager/postgres/issues/1434
 * Its own `listen` does the same, but tries again without a pause while the
 * database restarts.
 *
 * @param onConnect - Called each time that notifications start to arrive. What
 *   was sent since the connection before is lost.
 * @returns A function that stops.
 */
export function listen(
  channel: string,
  onMessage: (message: string) => void,
  onConnect: () => void,
) {
  const url = new URL(env.POSTGRES_LISTEN_URL);
  // Read `sslmode` in the URL as libpq and the write connection do: `require`
  // encrypts, and `verify-full` also checks the server certificate.
  url.searchParams.set("uselibpqcompat", "true");
  let stop = () => {};
  let retryMs = FIRST_RETRY_MS;

  async function connect() {
    const client = new Client({
      application_name: "journl_notifications",
      connectionString: url.href,
      connectionTimeoutMillis: 5_000,
      keepAlive: true,
      keepAliveInitialDelayMillis: 10_000,
      query_timeout: 5_000,
      ssl: env.POSTGRES_LISTEN_SSL && { rejectUnauthorized: false },
    });
    let isOpen = true;
    const close = () => {
      isOpen = false;
      void client.end().catch(() => {});
    };
    stop = close;
    const connectAgain = () => {
      if (!isOpen) return;
      close();
      // Not all servers at the same moment.
      const timer = setTimeout(connect, retryMs * (0.5 + Math.random() / 2));
      retryMs = Math.min(MAX_RETRY_MS, retryMs * 2);
      stop = () => clearTimeout(timer);
    };
    client.on("error", connectAgain);
    client.once("end", connectAgain);
    client.on("notification", ({ payload }) => {
      if (isOpen && payload) onMessage(payload);
    });
    try {
      await client.connect();
      await client.query(`LISTEN ${escapeIdentifier(channel)}`);
      if (!isOpen) return;
      retryMs = FIRST_RETRY_MS;
      onConnect();
    } catch (error) {
      if (isOpen)
        console.error("Could not listen for PostgreSQL notifications", {
          code:
            error instanceof Error && "code" in error ? error.code : undefined,
        });
      connectAgain();
    }
  }

  void connect();
  return () => stop();
}

export const db = drizzle({ client, relations });

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
