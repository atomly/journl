import { randomUUID } from "node:crypto";
import { createCollaborativeDocument } from "@acme/better-editor/engine/collaboration";
import type { DocumentBlock, DocumentOperation } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { type APIRequestContext, expect } from "@playwright/test";
import { documentProtocol } from "~/documents/protocol";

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
  const call = async (procedure: string, input: object) => {
    const response = await request.post(`/api/trpc/document.${procedure}`, {
      data: { json: { documentId, protocol: documentProtocol, ...input } },
    });
    expect(response.ok(), await response.text()).toBe(true);
    return (await response.json()).result.data.json;
  };
  const opened = await call("open", {});
  const replica = createCollaborativeDocument({
    definition: journlDocument,
    update: Buffer.from(opened.state, "base64"),
  });
  try {
    const update = replica.edit(edit(replica.blocks()));
    if (!update) throw new Error("The edit changes nothing");
    return await call("commit", {
      base: opened.revision,
      id,
      update: Buffer.from(update).toString("base64"),
    });
  } finally {
    replica.destroy();
  }
}
