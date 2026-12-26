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
 * Increase it when edits are sent or merged in another way, or when a rule of a block changes that the fingerprint does not see. Nothing in a
 * definition shows such a change.
 */
const WIRE_FORMAT = 8;

/**
 * What a browser and a server must have in common. A browser that was opened
 * before a deployment is told to reload if this changed. Its editor could
 * otherwise drop content that it does not know.
 */
export const documentVersion = (definition: DocumentDefinition) =>
  `${WIRE_FORMAT}.${definitionFingerprint(definition)}`;

/**
 * The most that one save can send, in base64 characters. A save that merges
 * with a move holds the whole note, which this fits up to about 2 million
 * letters.
 *
 * Hosts refuse larger requests before they reach the app. Vercel does so at
 * 4.5 MB.
 */
export const MAX_WRITE_SIZE = 4_000_000;

const zBytes = z.base64().max(MAX_WRITE_SIZE);

/** Comes with every request. */
export const zCaller = z.object({
  /**
   * The account that typed the edits. Someone else may have signed in since,
   * in another tab. Their account must not decide what happens to them.
   */
  account: z.string(),
  version: z.string(),
});

export const zWrite = z.object({
  base: z.number().int().nonnegative(),
  baseState: zBytes.optional(),
  documentId: z.string().min(1),
  /** Made by BetterEditor, see `createEditorId`. */
  id: z.uuid(),
  resumes: zBytes.optional(),
  stateVector: zBytes,
  update: zBytes,
}) satisfies z.ZodType<DocumentWrite>;

export const zRead = z.object({
  documentId: z.string().min(1),
  stateVector: zBytes,
});

export const zUpdate = z.object({
  revision: z.number(),
  update: z.string().optional(),
}) satisfies z.ZodType<DocumentUpdate>;

export const zReceipt = z.object({
  latest: zUpdate,
  saved: z.boolean(),
}) satisfies z.ZodType<DocumentReceipt>;

type Reason = DocumentError["reason"];

/** The answer to a request that will fail again. */
export const zProblem = z.object({
  error: z.enum(["missing", "outdated", "refused"] satisfies readonly Reason[]),
});

/** The body decides what the browser does. The status is for logs and caches. */
export const PROBLEM_STATUS: Record<Reason, number> = {
  missing: 404,
  outdated: 412,
  refused: 400,
};

/** Any event on the stream. Its other values belong to its type. */
export const zEnvelope = z.looseObject({
  documentId: z.string(),
  type: z.string(),
});
