import { createSseTransport } from "@acme/better-editor/collaboration/sse";

export function decodeUpdate(value: string) {
  return Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
}

export const subscribeCollaborationEvents = createSseTransport({
  decode(data) {
    const message: unknown = JSON.parse(data);
    if (
      !message ||
      typeof message !== "object" ||
      !("pageId" in message) ||
      !("revision" in message)
    )
      return;
    const { pageId, revision } = message;
    if (
      typeof pageId !== "string" ||
      typeof revision !== "number" ||
      !Number.isSafeInteger(revision) ||
      revision < 0
    )
      return;
    let update: Uint8Array | undefined;
    if ("update" in message && typeof message.update === "string") {
      try {
        update = decodeUpdate(message.update);
      } catch {
        // Deliver the revision so the session can fetch the missing update.
      }
    }
    return {
      documentId: pageId,
      guardedRevision:
        "agentRevision" in message && typeof message.agentRevision === "number"
          ? message.agentRevision
          : undefined,
      revision,
      update,
    };
  },
  url(ids) {
    const params = new URLSearchParams();
    for (const id of ids) params.append("page", id);
    return `/api/collaboration/events?${params}`;
  },
});
