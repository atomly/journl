import type {
  DocumentReceipt,
  DocumentUpdate,
} from "@acme/better-editor/server";
import { documents } from "~/documents/server";

type Answers = {
  commit: DocumentReceipt;
  read: DocumentUpdate;
};

/** What a request was refused with. */
export class Refused extends Error {
  constructor(
    readonly status: number,
    readonly reason?: string,
  ) {
    super(`Refused with ${status} ${reason ?? ""}`);
  }
}

/**
 * Send what a browser tab sends.
 *
 * @param account - Who is signed in. The body can name another one.
 * @throws Refused
 */
export async function send<Action extends keyof Answers>(
  account: string,
  action: Action,
  body: object,
): Promise<Answers[Action]> {
  const { POST } = documents.handlers({ authorize: async () => account });
  const response = await POST(
    new Request(`https://journl.example/api/documents/${action}`, {
      body: JSON.stringify({ account, version: documents.version, ...body }),
      headers: { "Content-Type": "application/json" },
      method: "POST",
    }),
  );
  if (response.ok) return response.json();
  const answer = await response.json().catch(() => undefined);
  throw new Refused(response.status, answer?.error);
}

/** Follow documents as a browser tab does, with an `EventSource`. */
export function streamOf(
  authorize: () => Promise<string | undefined>,
  documentIds: readonly string[],
  signal: AbortSignal,
) {
  const url = new URL("https://journl.example/api/documents/events");
  for (const id of documentIds) url.searchParams.append("document", id);
  return documents.handlers({ authorize }).GET(new Request(url, { signal }));
}
