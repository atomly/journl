import { createSseTransport } from "@acme/better-editor/collaboration/sse";
import { type DocumentEvent, zDocumentEvent } from "~/documents/events";

/** Yjs updates are bytes. JSON carries them as base64. */
export function encodeUpdate(bytes: Uint8Array) {
  let string = "";
  // A long document has more bytes than a function call accepts as arguments.
  for (let i = 0; i < bytes.length; i += 8192)
    string += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(string);
}

export function decodeUpdate(value: string) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

/**
 * Listen to everything that happens to a document. All open documents in a tab
 * share one connection. See `documents/events.ts` for the events.
 */
export const subscribeToDocumentEvents = createSseTransport<DocumentEvent>({
  decode(data) {
    const { data: event } = zDocumentEvent.safeParse(JSON.parse(data));
    // An open tab can be older than the server. Ignore events it does not know.
    return event && { documentId: event.documentId, event };
  },
  url(documentIds) {
    const params = new URLSearchParams();
    for (const id of documentIds) params.append("document", id);
    return `/api/collaboration/events?${params}`;
  },
});
