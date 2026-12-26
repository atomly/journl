import { createDocumentServer, sendCurrent } from "@acme/better-editor/server";
import { sql } from "@acme/db";
import { listenForNotifications } from "@acme/db/client";
import { journlDocument } from "@acme/document/definition";
import type { TRPCContext } from "~/trpc/trpc";
import { mentionsChanged, titleChanged } from "./events";
import { readMentions } from "./mentions";
import { documentStorage } from "./storage";
import { readTitles } from "./titles";

/** PostgreSQL channel of everything that happens to documents. */
const CHANNEL = "journl_document_event";

/** Read, change, save and follow the notes of Journl. */
export const documents = createDocumentServer({
  definition: journlDocument,
  events: [
    sendCurrent(titleChanged, readTitles),
    sendCurrent(mentionsChanged, readMentions),
  ],
  notifications: {
    // PostgreSQL refuses a notification of 8000 bytes or more.
    maxBytes: 7999,
    /** PostgreSQL delivers it only if the transaction commits. */
    async publish(message, tx: TRPCContext["db"]) {
      await tx.execute(sql`select pg_notify(${CHANNEL}, ${message})`);
    },
    subscribe: (receive, lost) =>
      listenForNotifications(CHANNEL, receive, lost),
  },
  storage: documentStorage,
});
