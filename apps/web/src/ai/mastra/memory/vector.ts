import "server-only";

import { LibSQLVector } from "@mastra/libsql";
import { env } from "~/env";
import { ProtectedPgVector } from "./protected-postgres";

type JournlVector = LibSQLVector | ProtectedPgVector;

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

  return new ProtectedPgVector({
    connectionString,
    id: "journl-mastra-pg-vector",
  });
}

export const journlVector = createVector();
