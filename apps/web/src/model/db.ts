import type { DbTransaction, db } from "@acme/db/client";

/** The database, or a transaction that is already open. */
export type Db = typeof db | DbTransaction;
