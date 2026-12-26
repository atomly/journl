import {
  documentBlocks,
  type StoredBlock,
  type StoredEdge,
} from "@acme/document";
import { historicalFixtures } from "@acme/document/fixtures";
import { expect, test, vi } from "vitest";
import { readJournalContent } from "./journal-content";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: {} }));

const entry = {
  date: "2026-10-01",
  document: null,
  document_id: "saved-document",
};
const saved = {
  documentId: entry.document_id,
  revision: 0,
  state: "shared state",
};

// Exercise the same stored-row reader that runs when no shared state exists.
function read(blocks: readonly StoredBlock[], edges: readonly StoredEdge[]) {
  return readJournalContent(entry, async (documentId) => {
    try {
      documentBlocks(blocks, edges);
      return saved;
    } catch {
      return { damaged: true, documentId };
    }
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
    expect(result).toEqual({
      date: entry.date,
      document_id: entry.document_id,
      ...(fixture.disposition === "load"
        ? { document: saved }
        : { contentReadError: true }),
    });
    expect(input).toEqual(original);
  },
);

test("an empty document can open and an ambiguous order never returns a partial document", async () => {
  expect((await read([], [])).document).toEqual(saved);
  const base = historicalFixtures[0]?.nodes[0];
  if (!base) throw new Error("Missing fixture");
  expect(await read([base, { ...base, id: "another-block" }], [])).toEqual({
    contentReadError: true,
    date: entry.date,
    document_id: entry.document_id,
  });
});
