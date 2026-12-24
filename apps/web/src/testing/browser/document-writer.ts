import { randomUUID } from "node:crypto";
import { openReplica } from "@acme/better-editor/engine/collaboration";
import type { DocumentBlock, DocumentOperation } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import {
  type APIRequestContext,
  type APIResponse,
  expect,
} from "@playwright/test";
import { documentProtocol } from "~/documents/protocol";

/** What a reader without anything has. */
const NOTHING = "AA==";

/**
 * Edit a saved document without a browser, like an agent or another device.
 *
 * Open tabs receive the result through their live connection.
 */
export async function writeToDocument(
  request: APIRequestContext,
  documentId: string,
  edit: (blocks: readonly DocumentBlock[]) => DocumentOperation[],
  id: string = randomUUID(),
): Promise<{ revision: number }> {
  const session = await request.get("/api/auth/get-session");
  const caller = {
    account: (await session.json()).user.id,
    documentId,
    protocol: documentProtocol,
  };
  const answerOf = async (response: APIResponse) => {
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).result.data.json;
  };
  const opened = await answerOf(
    await request.get("/api/trpc/document.read", {
      params: {
        input: JSON.stringify({ json: { ...caller, stateVector: NOTHING } }),
      },
    }),
  );
  const replica = openReplica({
    definition: journlDocument,
    update: Buffer.from(opened.update, "base64"),
  });
  try {
    const stateVector = Buffer.from(replica.stateVector()).toString("base64");
    const baseState = Buffer.from(replica.snapshot()).toString("base64");
    const update = replica.edit(edit(replica.blocks()));
    if (!update) throw new Error("The edit changes nothing");
    const receipt = await answerOf(
      await request.post("/api/trpc/document.commit", {
        data: {
          json: {
            ...caller,
            base: opened.revision,
            baseState,
            id,
            stateVector,
            update: Buffer.from(update).toString("base64"),
          },
        },
      }),
    );
    expect(receipt.saved).toBe(true);
    return receipt.latest;
  } finally {
    replica.destroy();
  }
}
