import "server-only";

import { LibSQLStore } from "@mastra/libsql";
import { env } from "~/env";
import { ProtectedPostgresStore } from "./protected-postgres";

type JournlStore = LibSQLStore | ProtectedPostgresStore;

function createStore(): JournlStore {
  const connectionString = env.POSTGRES_URL;

  if (!connectionString) {
    if (env.NODE_ENV !== "production") {
      console.warn(
        "[mastra] POSTGRES_URL is missing; falling back to in-memory storage.",
      );
    }

    return new LibSQLStore({
      id: "journl-mastra-libsql-fallback",
      url: ":memory:",
    });
  }

  return new ProtectedPostgresStore({
    connectionString,
    id: "journl-mastra-pg-storage",
  });
}

export const journlStore = createStore();
