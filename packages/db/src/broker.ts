import { sql } from "drizzle-orm";
import { type db, listenForNotifications } from "./client.ts";

/** The document stream and the events of the application share it. */
const CHANNEL = "journl_document_event";

type Receiver = { receive: (message: string) => void; lost: () => void };
let connection: { ready: Promise<void>; receivers: Set<Receiver> } | undefined;

/**
 * Carries messages between the processes of the server, through PostgreSQL.
 * Receivers share one connection, and ignore messages that are not for them.
 */
export const broker = {
  /** PostgreSQL refuses a message of 8000 bytes or more. */
  maxBytes: 7999,

  /** Send a message. PostgreSQL delivers it only if the transaction commits. */
  async publish(message: string, tx: Pick<typeof db, "execute">) {
    await tx.execute(sql`select pg_notify(${CHANNEL}, ${message})`);
  },

  /**
   * Receive every message from now on.
   *
   * @param lost - Called once when the connection ends. Messages can be missed
   *   until the next subscription.
   * @returns Resolves once messages arrive.
   */
  subscribe(receive: (message: string) => void, lost: () => void) {
    connection ??= connect();
    connection.receivers.add({ lost, receive });
    return connection.ready;
  },
};

function connect() {
  const receivers = new Set<Receiver>();
  const current = {
    ready: listenForNotifications(
      CHANNEL,
      (message) => {
        for (const { receive } of receivers) receive(message);
      },
      () => {
        if (connection === current) connection = undefined;
        for (const { lost } of receivers) lost();
      },
    ),
    receivers,
  };
  return current;
}
