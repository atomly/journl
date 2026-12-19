import { expect, test, vi } from "vitest";
import { comments, handbook } from "../testing/handbook";
import { createCollaborativeDocument } from "./collaboration";

test("shared replicas preserve authored atoms, validate batches and never echo remote changes", () => {
  const base = createCollaborativeDocument({
    blocks: [{ id: "a", props: { tone: "note" }, type: "callout" }],
    definition: handbook,
  });
  const bytes = base.snapshot();
  const peer = createCollaborativeDocument({
    definition: handbook,
    update: bytes,
  });
  try {
    expect(() =>
      createCollaborativeDocument({ definition: comments, update: bytes }),
    ).toThrow();
    expect(peer.blockIdentities()).toEqual(base.blockIdentities());
    const echo = vi.fn();
    peer.subscribeLocal(echo);
    const update = base.edit([
      {
        data: {
          content: [{ props: { label: "Ada", userId: "1" }, type: "mention" }],
          props: { tone: "warning" },
          type: "callout",
        },
        id: "a",
        type: "update",
      },
    ]);
    if (!update) throw new Error("Expected edit");
    peer.applyUpdate(update);
    expect(peer.blocks()).toEqual(base.blocks());
    expect(echo).not.toHaveBeenCalled();
    const before = peer.snapshot();
    expect(() =>
      peer.edit([
        { id: "a", type: "remove" },
        { id: "missing", type: "remove" },
      ]),
    ).toThrow();
    expect(peer.snapshot()).toEqual(before);
  } finally {
    base.destroy();
    peer.destroy();
  }
});
