import * as YTiptap from "@tiptap/y-tiptap";
import { expect, test, vi } from "vitest";
import * as Y from "yjs";
import { AdapterReadError } from "../serialization/tiptap";
import { handbook } from "../testing/handbook";
import { createCollaborativeDocument } from "./collaboration";

// Count full-document reads without changing them.
vi.mock("@tiptap/y-tiptap", { spy: true });

/** What these checks need from a shared document. */
type Shared = {
  snapshot(): Uint8Array;
  blocks(): readonly unknown[];
  applyUpdate(update: Uint8Array): void;
};

const paragraphs = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    content: `Paragraph ${index}`,
    id: `b${index}`,
    type: "paragraph" as const,
  }));

/** Edit a raw copy, the way a peer with another schema or a bug could. */
function peerUpdate(document: Shared, change: (body: Y.XmlFragment) => void) {
  const peer = new Y.Doc();
  Y.applyUpdate(peer, document.snapshot());
  const before = Y.encodeStateVector(peer);
  change(peer.getXmlFragment("body"));
  return Y.encodeStateAsUpdate(peer, before);
}

function element(parent: Y.XmlFragment, index: number) {
  const child = parent.get(index);
  if (!(child instanceof Y.XmlElement)) throw new Error("Expected an element");
  return child;
}

function refuses(document: Shared, update: Uint8Array) {
  const before = JSON.stringify(document.blocks());
  expect(() => document.applyUpdate(update)).toThrow(AdapterReadError);
  expect(JSON.stringify(document.blocks())).toBe(before);
}

test("a remote node the definition lacks is refused, inside a block or as a new one", () => {
  const document = createCollaborativeDocument({
    blocks: paragraphs(3),
    definition: handbook,
  });
  try {
    refuses(
      document,
      peerUpdate(document, (body) => {
        element(element(body, 1), 0).insert(0, [new Y.XmlElement("unknown")]);
      }),
    );
    refuses(
      document,
      peerUpdate(document, (body) => {
        body.insert(1, [new Y.XmlElement("unknown")]);
      }),
    );
  } finally {
    document.destroy();
  }
});

test("a remote update that repeats a block ID is refused", () => {
  const document = createCollaborativeDocument({
    blocks: paragraphs(3),
    definition: handbook,
  });
  try {
    refuses(
      document,
      peerUpdate(document, (body) => {
        element(body, 2).setAttribute("id", "b0");
      }),
    );
  } finally {
    document.destroy();
  }
});

test("a block added locally counts when a remote update repeats its ID", () => {
  const document = createCollaborativeDocument({
    blocks: paragraphs(2),
    definition: handbook,
  });
  try {
    // The peer read the document before the local block existed.
    const peer = new Y.Doc();
    Y.applyUpdate(peer, document.snapshot());
    const before = Y.encodeStateVector(peer);
    document.applyUpdate(peerUpdate(document, () => {}));
    document.edit([
      {
        afterId: "b1",
        block: { content: "Mine", id: "local", type: "paragraph" },
        parentId: null,
        type: "insert",
      },
    ]);
    element(peer.getXmlFragment("body"), 0).setAttribute("id", "local");
    refuses(document, Y.encodeStateAsUpdate(peer, before));
  } finally {
    document.destroy();
  }
});

test("valid updates still apply after a refused one, and a removed ID can return", () => {
  const document = createCollaborativeDocument({
    blocks: paragraphs(3),
    definition: handbook,
  });
  const writer = createCollaborativeDocument({
    definition: handbook,
    update: document.snapshot(),
  });
  try {
    refuses(
      document,
      peerUpdate(document, (body) => {
        element(body, 2).setAttribute("id", "b0");
      }),
    );
    const send = (change: () => void) => {
      const before = writer.stateVector();
      change();
      document.applyUpdate(writer.updateSince(before));
    };
    send(() => writer.edit([{ id: "b1", type: "remove" }]));
    send(() =>
      writer.edit([
        {
          afterId: null,
          block: { content: "Back", id: "b1", type: "paragraph" },
          parentId: null,
          type: "insert",
        },
      ]),
    );
    send(() =>
      writer.edit([
        {
          data: { content: "Edited", type: "paragraph" },
          id: "b2",
          type: "update",
        },
      ]),
    );
    expect(document.blocks().map((block) => block.id)).toEqual([
      "b1",
      "b0",
      "b2",
    ]);
    expect(JSON.stringify(document.blocks())).toContain("Edited");
  } finally {
    writer.destroy();
    document.destroy();
  }
});

test("typing in one block does not reread the whole document", () => {
  const document = createCollaborativeDocument({
    blocks: paragraphs(50),
    definition: handbook,
  });
  const writer = createCollaborativeDocument({
    definition: handbook,
    update: document.snapshot(),
  });
  try {
    const type = (text: string) => {
      const before = writer.stateVector();
      writer.edit([
        {
          data: { content: text, type: "paragraph" },
          id: "b7",
          type: "update",
        },
      ]);
      return writer.updateSince(before);
    };
    // The first update may prepare whatever the check needs.
    document.applyUpdate(type("a"));
    const updates = ["ab", "abc", "abcd"].map(type);
    const reads = vi.mocked(YTiptap.initProseMirrorDoc);
    reads.mockClear();
    for (const update of updates) document.applyUpdate(update);
    expect(reads).not.toHaveBeenCalled();
    expect(JSON.stringify(document.blocks())).toContain("abcd");
  } finally {
    writer.destroy();
    document.destroy();
  }
});
