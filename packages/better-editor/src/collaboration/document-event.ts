import type { StandardSchemaV1 } from "@standard-schema/spec";
import { z } from "zod/v4";

/**
 * Something that can happen to a document, described once for the server that
 * sends it and the browser that hears it.
 */
export type DocumentEvent<Data = unknown> = {
  readonly type: string;
  /** Checks what arrives. An event that does not match is ignored. */
  readonly data: StandardSchemaV1<unknown, Data>;
};

/** An event with a value that the server looks up for each reader. */
export type CurrentEvent = {
  readonly type: string;
  /**
   * @returns The value of each document that this account may see. It is sent
   *   when a browser connects, and after each announcement.
   */
  read(
    documentIds: readonly string[],
    account: string,
  ): Promise<readonly { documentId: string }[]>;
};

const zNothing = z.object({});

/**
 * Describe an event of your application. It travels on the connection that
 * brings the edits.
 *
 * @param type - Names it on the wire.
 * @param data - What it says, if it says more than that it happened.
 * @example
 * ```ts
 * // In a module that the server and the browser both import.
 * export const moved = defineDocumentEvent("moved");
 * export const archived = defineDocumentEvent(
 *   "archived",
 *   z.object({ by: z.string() }),
 * );
 * // On the server.
 * createDocumentServer({ events: [sendCurrent(archived, readArchived)], … });
 * await documents.announce(archived, [documentId], tx);
 * // In the browser.
 * useDocumentEvent(archived, documentId, ({ by }) => showWhoArchivedIt(by));
 * ```
 */
export function defineDocumentEvent(type: string): DocumentEvent<object>;
export function defineDocumentEvent<Data>(
  type: string,
  data: StandardSchemaV1<unknown, Data>,
): DocumentEvent<Data>;
export function defineDocumentEvent(
  type: string,
  data: StandardSchemaV1 = zNothing,
): DocumentEvent {
  if (type === documentSaved.type)
    throw new TypeError(`"${type}" is an event of BetterEditor`);
  return { data, type };
}

/**
 * Send the current value of an event, and not the one it had when it was
 * announced. A browser that was away then gets it when it connects.
 *
 * @param read - Leave out the documents that this account may not see.
 */
export function sendCurrent<Data>(
  { type }: DocumentEvent<Data>,
  read: (
    documentIds: readonly string[],
    account: string,
  ) => Promise<readonly ({ documentId: string } & NoInfer<Data>)[]>,
): CurrentEvent {
  return { read, type };
}

const zSaved = z.object({
  revision: z.number().int().nonnegative(),
  /** The change since the revision before. Absent if it has to be read. */
  update: z.base64().optional(),
});

/** Somebody saved. The first one after connecting says what is saved already. */
export const documentSaved: DocumentEvent<z.infer<typeof zSaved>> = {
  data: zSaved,
  type: "revision",
};
