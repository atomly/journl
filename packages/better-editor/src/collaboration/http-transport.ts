import type { z } from "zod/v4";
import {
  DocumentError,
  type DocumentTransport,
  type DocumentWrite,
} from "./document-transport";
import { MAX_WRITE_SIZE, zProblem, zReceipt, zUpdate } from "./wire";

export type HttpTransportOptions = {
  account: string;
  /** Where `documents.handlers` is mounted, such as `"/api/documents"`. */
  url: string;
  version: string;
  fetch: typeof fetch;
};

/** Reaches a document server over HTTP. */
export type HttpTransport = Pick<DocumentTransport, "commit" | "read">;

/** Reads and saves documents through the handlers of a `DocumentServer`. */
export function httpTransport({
  account,
  fetch,
  url,
  version,
}: HttpTransportOptions): HttpTransport {
  async function send<Answer>(
    action: keyof HttpTransport,
    body: object,
    answer: z.ZodType<Answer>,
  ) {
    const response = await fetch(`${url}/${action}`, {
      body: JSON.stringify({ ...body, account, version }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    });
    if (response.ok) return answer.parse(await response.json());
    // Only the server knows whether trying again can help. A proxy or a host
    // can answer with any status.
    const problem = zProblem.safeParse(await response.json().catch(() => {}));
    if (problem.success) throw new DocumentError(problem.data.error);
    throw new Error(`The document server answered with ${response.status}.`);
  }

  return {
    async commit(write) {
      // A host would refuse it with an answer that looks like a lost
      // connection, and it would be tried again forever.
      if (sizeOf(write) > MAX_WRITE_SIZE) throw new DocumentError("refused");
      return send("commit", write, zReceipt);
    },
    read: (documentId, stateVector) =>
      send("read", { documentId, stateVector }, zUpdate),
  };
}

const sizeOf = ({ baseState, resumes, stateVector, update }: DocumentWrite) =>
  [baseState, resumes, stateVector, update].join("").length;
