import { z } from "zod/v4";
import { definitionFingerprint } from "../spec/fingerprint";
import type { DocumentDefinition } from "../spec/types";
import type {
  DocumentError,
  DocumentReceipt,
  DocumentUpdate,
  DocumentWrite,
} from "./document-transport";

/**
 * Increase it when edits are sent or merged in another way, or when a rule of a
 * block changes that the fingerprint does not see. Nothing in a definition
 * shows such a change.
 */
const WIRE_FORMAT = 9;

/**
 * What a browser and a server must have in common. A tab that was opened before
 * a deployment is told to reload if this changed. Its editor could otherwise
 * drop content that it does not know.
 */
export const documentVersion = (definition: DocumentDefinition) =>
  `${WIRE_FORMAT}.${definitionFingerprint(definition)}`;

/**
 * The most that one save can send, in base64 characters. That is about 2 million
 * letters that somebody pastes at once.
 *
 * Hosts refuse larger requests before they reach the app. Vercel does so at
 * 4.5 MB.
 */
export const MAX_WRITE_SIZE = 4_000_000;

/** A tab with more open documents than this has to follow fewer. */
const MAX_FOLLOWED = 64;

const zId = z.string().min(1);
const zBytes = z.base64().max(MAX_WRITE_SIZE);

/** Comes with every request that reads or saves. */
export const zCaller = z.object({ version: z.string() });

export const zWrite = z.object({
  documentId: zId,
  known: zBytes,
  update: zBytes,
}) satisfies z.ZodType<DocumentWrite>;

export const zRead = z.object({ documentId: zId, known: zBytes });

export const zFollowed = z.array(zId).min(1).max(MAX_FOLLOWED);

export const zUpdate = z.object({
  revision: z.number(),
  update: z.string().optional(),
}) satisfies z.ZodType<DocumentUpdate>;

export const zReceipt = z.object({
  latest: zUpdate,
  saved: z.boolean(),
}) satisfies z.ZodType<DocumentReceipt>;

/**
 * Somebody saved. Servers tell it each other and their open tabs. The first one
 * after a tab connects only says what is saved already.
 */
export const zSaved = z.object({
  documentId: zId,
  revision: z.number().int().nonnegative(),
  type: z.literal("revision"),
  /** The change since the revision before. Absent if it has to be read. */
  update: z.base64().optional(),
});
export type Saved = z.infer<typeof zSaved>;

/** @returns Undefined if this version does not know the message. */
export function readSaved(message: string): Saved | undefined {
  try {
    return zSaved.safeParse(JSON.parse(message)).data;
  } catch {
    return undefined;
  }
}

type Reason = DocumentError["reason"];

/** The answer to a request that will fail again. */
export const zProblem = z.object({
  error: z.enum(["missing", "outdated", "refused"] satisfies readonly Reason[]),
});
