import { drizzle } from "drizzle-orm/postgres-js";
import { escapeIdentifier } from "pg";
import postgres from "postgres";

import { dbEnv } from "./env.ts";
import {
  createNotificationClient,
  resolvePostgresSsl,
} from "./postgres-connections.ts";
import * as schema from "./schema.ts";

type PostgresClient = ReturnType<typeof postgres>;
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
  const listener = createNotificationClient(dbEnv());
  if (!listener) {
    console.error("Collaboration requires a session-mode POSTGRES_LISTEN_URL.");
    return;
  }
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
      const code =
        error instanceof Error && "code" in error ? error.code : "unknown";
      console.error("Collaboration listener failed to connect or LISTEN", code);
      close();
      throw error;
    });
}

export const db = drizzle(client, {
  casing: "snake_case",
  schema,
});

export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
