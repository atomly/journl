import {
  documentBlocks,
  type StoredBlock,
  type StoredEdge,
} from "@acme/document";
import { historicalFixtures } from "@acme/document/fixtures";
import { expect, test } from "vitest";
import { readJournalContent } from "./journal-content";

const entry = {
  date: "2026-10-01",
  document_id: "saved-document",
  initial: null,
};
const saved = {
  documentId: entry.document_id,
  guardedRevision: 0,
  revision: 0,
  state: "shared state",
};

// Exercise the same stored-row reader that runs when no shared state exists.
function read(blocks: readonly StoredBlock[], edges: readonly StoredEdge[]) {
  return readJournalContent(entry, async () => {
    documentBlocks(blocks, edges);
    return saved;
  });
}

test.each(historicalFixtures)(
  "journal list isolates $name without altering its original rows",
  async (fixture) => {
    const input = {
      block_edges: fixture.edges,
      block_nodes: fixture.nodes,
      date: "2026-10-01",
      document_id: "saved-document",
    };
    const original = structuredClone(input);
    const result = await read(input.block_nodes, input.block_edges);
    expect("contentReadError" in result && result.contentReadError).toBe(
      fixture.disposition !== "load",
    );
    if (fixture.disposition === "load") expect(result.initial).toEqual(saved);
    else expect(result).not.toHaveProperty("initial");
    expect(result).not.toHaveProperty("blocks");
    expect(result).not.toHaveProperty("block_nodes");
    expect(result).not.toHaveProperty("block_edges");
    expect(input).toEqual(original);
  },
);

test("an empty document can open and an ambiguous order never returns a partial document", async () => {
  expect((await read([], [])).initial).toEqual(saved);
  const base = historicalFixtures[0]?.nodes[0];
  if (!base) throw new Error("Missing fixture");
  expect(await read([base, { ...base, id: "another-block" }], [])).toEqual({
    contentReadError: true,
    date: entry.date,
    document_id: entry.document_id,
  });
});
