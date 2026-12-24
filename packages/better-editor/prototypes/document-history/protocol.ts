import { z } from "zod/v4";

/** The saved note, as a page or a feed row would receive it. */
export type DocumentSnapshot = {
  documentId: string;
  revision: number;
  state: string;
};

export type DocumentWrite = {
  id: string;
  documentId: string;
  /** Saved revision the edit was typed on. */
  base: number;
  /** Which parts of the note this writer has, so the answer can be small. */
  stateVector: string;
  update: string;
  /** The note at `base`. Sent only after the server asked for it. */
  baseState?: string;
};

export type DocumentUpdate = { revision: number; update?: string };

/** `saved: false` asks for the same write again, with `baseState`. */
export type DocumentReceipt = { saved: boolean; latest: DocumentUpdate };

export type DocumentTransport = {
  read(documentId: string, stateVector: string): Promise<DocumentUpdate>;
  commit(write: DocumentWrite): Promise<DocumentReceipt>;
  subscribe(listener: (update: DocumentUpdate) => void): () => void;
};

export const encodeBytes = (bytes: Uint8Array) =>
  z.util.uint8ArrayToBase64(bytes);
export const decodeBytes = (text: string) => z.util.base64ToUint8Array(text);
