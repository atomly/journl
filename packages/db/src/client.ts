import { drizzle } from "drizzle-orm/postgres-js";
import { escapeIdentifier, Client as NotificationClient } from "pg";
import postgres from "postgres";

import { dbEnv } from "./env.ts";
import * as schema from "./schema.ts";

type PostgresClient = ReturnType<typeof postgres>;
type PostgresSslOption = "require" | false;
type PostgresSslMode = ReturnType<typeof dbEnv>["POSTGRES_SSL_MODE"];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

function resolvePostgresSsl(
  connectionString: string,
  mode: PostgresSslMode,
): PostgresSslOption {
  if (mode === "require") {
    return "require";
  }

  if (mode === "disable") {
    return false;
  }

  try {
    const { hostname } = new URL(connectionString);

    return LOOPBACK_HOSTS.has(hostname) ? false : "require";
  } catch {
    return "require";
  }
}

function createPostgresClient(): PostgresClient {
  const env = dbEnv();
  const connectionString = env.POSTGRES_URL;
  const ssl = resolvePostgresSsl(connectionString, env.POSTGRES_SSL_MODE);

  return postgres(connectionString, {
    connect_timeout: 10,
    idle_timeout: 20,
    max: 1,
    prepare: false,
    ssl,
  });
}

const client = createPostgresClient();
export function listenForNotifications(
  channel: string,
  receive: (payload: string) => void,
  disconnected: () => void,
) {
  const env = dbEnv();
  const url =
    env.POSTGRES_LISTEN_URL ??
    (LOOPBACK_HOSTS.has(new URL(env.POSTGRES_URL).hostname)
      ? env.POSTGRES_URL
      : undefined);
  if (!url) return;
  const listener = new NotificationClient({
    application_name: "journl_collaboration_listener",
    connectionString: url,
    connectionTimeoutMillis: 5_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    query_timeout: 5_000,
    ssl: resolvePostgresSsl(url, env.POSTGRES_SSL_MODE) === "require",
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
  return listener
    .connect()
    .then(() => listener.query(`LISTEN ${escapeIdentifier(channel)}`))
    .catch((error: unknown) => {
      close();
      throw error;
    });
}

export const db = drizzle(client, {
  casing: "snake_case",
  schema,
});

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
