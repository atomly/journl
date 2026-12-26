import { z } from "zod/v4";
import { documentSaved } from "../collaboration/document-event";

const zSaved = z.object({
  documentId: z.string(),
  revision: z.number().int().nonnegative(),
  type: z.literal(documentSaved.type),
  /** The change since the revision before. Absent if it is too large. */
  update: z.base64().optional(),
});
const zAnnounced = z.object({
  documentIds: z.array(z.string()),
  type: z.string(),
});

export type SavedSignal = z.infer<typeof zSaved>;
/** An event of the application. Its current value is read for each reader. */
export type AnnouncedSignal = z.infer<typeof zAnnounced>;

/**
 * What travels between the processes of a server: which documents changed, and
 * how. Each stream checks access before it passes anything on.
 */
export type DocumentSignal = SavedSignal | AnnouncedSignal;

export const isSaved = (signal: DocumentSignal): signal is SavedSignal =>
  "documentId" in signal;

const bytesOf = (message: string) => new TextEncoder().encode(message).length;

/**
 * @param maxBytes - An edit that does not fit is left out, and browsers read it
 *   instead.
 */
export function writeSaved(
  saved: Omit<SavedSignal, "type">,
  maxBytes = Number.POSITIVE_INFINITY,
) {
  const signal: SavedSignal = { ...saved, type: documentSaved.type };
  const message = JSON.stringify(signal);
  return bytesOf(message) <= maxBytes
    ? message
    : JSON.stringify({ ...signal, update: undefined });
}

/** @returns As few messages as `maxBytes` allows. */
export function writeAnnouncements(
  { documentIds, type }: AnnouncedSignal,
  maxBytes = Number.POSITIVE_INFINITY,
): string[] {
  if (!documentIds.length) return [];
  const message = JSON.stringify({ documentIds, type });
  if (documentIds.length === 1 || bytesOf(message) <= maxBytes)
    return [message];
  const half = Math.ceil(documentIds.length / 2);
  return [documentIds.slice(0, half), documentIds.slice(half)].flatMap((ids) =>
    writeAnnouncements({ documentIds: ids, type }, maxBytes),
  );
}

/** @returns Undefined if this version does not know the message. */
export function readSignal(message: string): DocumentSignal | undefined {
  try {
    return z.union([zSaved, zAnnounced]).safeParse(JSON.parse(message)).data;
  } catch {
    return undefined;
  }
}
