import "server-only";

import { LibSQLVector } from "@mastra/libsql";
import { PgVector } from "@mastra/pg";
import { env } from "~/env";
import { MASTRA_SCHEMA } from "./schema";

type JournlVector = LibSQLVector | PgVector;

function createVector(): JournlVector {
  const connectionString = env.POSTGRES_URL;

  if (!connectionString) {
    if (env.NODE_ENV !== "production") {
      console.warn(
        "[mastra] POSTGRES_URL is missing; falling back to in-memory storage.",
      );
    }

    return new LibSQLVector({
      id: "journl-mastra-libsql-fallback",
      url: ":memory:",
    });
  }

  return new PgVector({
    connectionString,
    id: "journl-mastra-pg-vector",
    schemaName: MASTRA_SCHEMA,
  });
}

export const journlVector = createVector();
