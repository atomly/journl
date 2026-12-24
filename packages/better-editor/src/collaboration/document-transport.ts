import { z } from "zod/v4";

/**
 * A saved copy of one document. Send it to the browser with the rest of a page
 * and store it as it is. `state` is BetterEditor's own format.
 */
export type DocumentSnapshot = {
  documentId: string;
  /** Goes up by one with every saved write. Zero for a new document. */
  revision: number;
  state: string;
};

/** One batch of edits. People and agents send the same thing. */
export type DocumentWrite = {
  /** Chosen by the writer. An ID is saved once, however often it arrives. */
  id: string;
  documentId: string;
  /** Saved revision that the edits were made on. */
  base: number;
  /** What the writer has, so that the answer holds only the rest. */
  stateVector: string;
  update: string;
  /**
   * The saved copy at `base`. Leave it out at first, and send the same write
   * again with it when the receipt says `saved: false`.
   */
  baseState?: string;
  /** The part of `update` that an earlier write already saved. */
  resumes?: string;
};

export type DocumentUpdate = {
  documentId: string;
  /** Latest saved revision. */
  revision: number;
  /** What the reader is missing. Absent if that is nothing, or too large to push. */
  update?: string;
};

export type DocumentReceipt = {
  /**
   * False if blocks were moved, removed or retyped since `base`, and merging
   * needs the version the edits were made on. Nothing was stored. Send the
   * same write again with `baseState`.
   */
  saved: boolean;
  /**
   * What the writer is missing. When `saved` is true and there is no `update`,
   * the saved document is `base` plus exactly this write.
   */
  latest: DocumentUpdate;
};

/**
 * Trying again cannot help.
 *
 * - `missing`: the document does not exist, or this person may not edit it. The
 *   two look the same on purpose.
 * - `refused`: this can never be saved or read, for example because it is
 *   damaged. Nothing was changed.
 * - `outdated`: this copy of the application is too old. Reload it.
 */
export class DocumentError extends Error {
  constructor(
    readonly reason: "missing" | "refused" | "outdated",
    options?: ErrorOptions,
  ) {
    super(`The document could not be read or saved: ${reason}.`, options);
    this.name = "DocumentError";
  }
}

export const encodeBytes = (bytes: Uint8Array) =>
  z.util.uint8ArrayToBase64(bytes);

/** @throws If the text is not base64. */
export const decodeBytes = (text: string) => z.util.base64ToUint8Array(text);
