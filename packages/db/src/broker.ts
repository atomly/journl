import { sql } from "drizzle-orm";
import { type db, listen } from "./client.ts";

/** The document stream and the events of the application share it. */
const CHANNEL = "journl_document_event";

type Listener = {
  onMessage(message: string): void;
  /**
   * Messages arrive from now on. Called again each time that the connection is
   * back. What was sent in the meantime is lost, so read it again then.
   */
  onConnect(): void;
};
const listeners = new Set<Listener>();
let isListening = false;
let isConnected = false;

/**
 * Carries messages between the processes of the server, through PostgreSQL.
 * Listeners share one connection, and ignore messages that are not for them.
 */
export const broker = {
  /** PostgreSQL refuses a message of 8000 bytes or more. */
  maxBytes: 7999,

  /** Send a message. PostgreSQL delivers it only if the transaction commits. */
  async publish(message: string, tx: Pick<typeof db, "execute">) {
    await tx.execute(sql`select pg_notify(${CHANNEL}, ${message})`);
  },

  /** Receive every message, for as long as this process runs. */
  async subscribe(listener: Listener) {
    listeners.add(listener);
    if (isConnected) listener.onConnect();
    if (isListening) return;
    isListening = true;
    listen(
      CHANNEL,
      (message) => {
        for (const { onMessage } of listeners) onMessage(message);
      },
      () => {
        isConnected = true;
        for (const { onConnect } of listeners) onConnect();
      },
    );
  },
};
