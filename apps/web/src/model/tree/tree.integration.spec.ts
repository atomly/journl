import { randomUUID } from "node:crypto";
import { eq } from "@acme/db";
import * as schema from "@acme/db/schema";
import { createWorkspace } from "@acme/db/workspaces";
import { beforeEach, expect, test, vi } from "vitest";
import { createPostgresFixture } from "~/testing/postgres";
import { deleteDocument } from "../document";
import { createFolder, deleteFolder } from "../folder";
import { readPages } from "../page";
import { moveNode } from "./move";
import { insertEdge, readSiblings } from "./order";
import {
  ancestorNodeIds,
  readChildren,
  readNestedPages,
  readPath,
} from "./read";

vi.mock("@acme/db/client", () => ({ db: {} }));
vi.mock("~/env", () => ({ env: {} }));
vi.mock("~/workflows/document-embedding", () => ({
  startDocumentEmbedding: vi.fn(),
}));

const { client, db, queries } = createPostgresFixture({
  BlockNode: schema.BlockNode,
  Document: schema.Document,
  DocumentReference: schema.DocumentReference,
  ExploreRefreshOutbox: schema.ExploreRefreshOutbox,
  ExploreSnapshot: schema.ExploreSnapshot,
  ExploreState: schema.ExploreState,
  Folder: schema.Folder,
  FolderDeletionOutbox: schema.FolderDeletionOutbox,
  Page: schema.Page,
  TreeEdge: schema.TreeEdge,
  TreeNode: schema.TreeNode,
  user: schema.user,
});
const integration = test;
const owner = "tree-order-fixture";
const workspaceId = crypto.randomUUID();
const author = { userId: owner, workspaceId };
const ids = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const folderId = randomUUID();

beforeEach(async () => {
  await client.unsafe(
    'TRUNCATE tree_edge, tree_node, page, document, folder, folder_deletion_outbox, "user" CASCADE',
  );
  await db
    .insert(schema.user)
    .values({ email: "tree@example.invalid", id: owner, name: "Tree fixture" });
  await createWorkspace(db, {
    icon: "House",
    id: workspaceId,
    name: "Personal",
    owner_id: owner,
  });
  await client`INSERT INTO folder (id, workspace_id,user_id, name) VALUES (${folderId}, ${workspaceId}, ${owner}, 'Fixture folder')`;
  await client`INSERT INTO tree_node (id, workspace_id,user_id, node_type, folder_id) VALUES (${folderId}, ${workspaceId}, ${owner}, 'folder', ${folderId})`;
  for (const id of ids) {
    await client`INSERT INTO document (id, workspace_id,user_id) VALUES (${id}, ${workspaceId}, ${owner})`;
    await client`INSERT INTO page (id, document_id, workspace_id,user_id, title) VALUES (${id}, ${id}, ${workspaceId}, ${owner}, ${id})`;
    await client`INSERT INTO tree_node (id, workspace_id,user_id, node_type, page_id) VALUES (${id}, ${workspaceId}, ${owner}, 'page', ${id})`;
    await db.transaction((tx) =>
      insertEdge(tx, author, id, { parent_node_id: null, position: "after" }),
    );
  }
});

async function read(parentNodeId: string | null = null) {
  const edges = await readSiblings(db, workspaceId, parentNodeId);
  for (const [index, edge] of edges.entries()) {
    expect(edge.prev_edge_id).toBe(edges[index - 1]?.id ?? null);
    expect(edge.next_edge_id).toBe(edges[index + 1]?.id ?? null);
  }
  return edges;
}

integration(
  "a healthy move locks once and repairs each affected container once",
  async () => {
    for (const parentNodeId of [null, folderId]) {
      queries.length = 0;
      await db.transaction((tx) =>
        moveNode(tx, workspaceId, ids[0] ?? "", {
          parent_node_id: parentNodeId,
          position: "after",
        }),
      );
      expect(
        queries.filter((query) => query.includes("for no key update")),
      ).toHaveLength(1);
      expect(
        queries.filter((query) =>
          query.includes('order by "tree_edge"."created_at"'),
        ),
      ).toHaveLength(parentNodeId === null ? 1 : 2);
    }
  },
);

integration(
  "deleting a folder and queueing its contents commit or roll back together",
  async () => {
    const [pageId, ...others] = ids;
    if (!pageId) throw new Error("The fixture has no page.");
    await db.transaction(async (tx) => {
      await insertEdge(tx, author, folderId, { parent_node_id: null });
      await moveNode(tx, workspaceId, pageId, { parent_node_id: folderId });
    });
    await expect(
      db.transaction(async (tx) => {
        await deleteFolder(tx, workspaceId, folderId);
        throw new Error("Injected transaction failure");
      }),
    ).rejects.toThrow("Injected transaction failure");
    expect((await read()).map((edge) => edge.node_id)).toEqual([
      folderId,
      ...others,
    ]);
    expect((await read(folderId)).map((edge) => edge.node_id)).toEqual([
      pageId,
    ]);
    expect(await db.select().from(schema.FolderDeletionOutbox)).toEqual([]);

    const jobId = await db.transaction((tx) =>
      deleteFolder(tx, workspaceId, folderId),
    );
    expect((await read()).map((edge) => edge.node_id)).toEqual(others);
    expect(await db.select().from(schema.Folder)).toEqual([]);
    expect(await db.select().from(schema.FolderDeletionOutbox)).toMatchObject([
      {
        dispatched_at: null,
        id: jobId,
        payload: {
          documentIds: [pageId],
          folderIds: [],
          subtreeNodeIds: [pageId],
        },
      },
    ]);
  },
);

integration(
  "a concurrent reorder invalidates the next page cursor",
  async () => {
    const first = await readChildren(db, workspaceId, {
      limit: 2,
      parentNodeId: null,
    });
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[1] ?? "", {
        parent_node_id: null,
        position: "after",
      }),
    );
    const second = await readChildren(db, workspaceId, {
      cursor: first.nextCursor,
      limit: 2,
      parentNodeId: null,
    });
    expect(second.resetRequired).toBe(true);
    expect(second.items.map((edge) => edge.node_id)).toEqual([ids[0], ids[2]]);
  },
);

integration(
  "paginating a fresh read after a bottom move yields every node exactly once",
  async () => {
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[0] ?? "", {
        parent_node_id: null,
        position: "after",
      }),
    );
    const first = await readChildren(db, workspaceId, {
      limit: 2,
      parentNodeId: null,
    });
    const second = await readChildren(db, workspaceId, {
      cursor: first.nextCursor,
      limit: 2,
      parentNodeId: null,
    });
    expect(
      [...first.items, ...second.items].map((edge) => edge.node_id),
    ).toEqual([...ids.slice(1), ids[0]]);
    expect(second.nextCursor).toBeUndefined();
  },
);

integration(
  "an invalid destination rolls back without damaging the original chain",
  async () => {
    await expect(
      db.transaction((tx) =>
        moveNode(tx, workspaceId, ids[0] ?? "", {
          parent_node_id: randomUUID(),
          position: "after",
        }),
      ),
    ).rejects.toThrow("Destination folder not found");
    expect((await read()).map((edge) => edge.node_id)).toEqual(ids);
  },
);

integration(
  "a move repairs strands broken by an older cascading page deletion",
  async () => {
    await db
      .delete(schema.Document)
      .where(eq(schema.Document.id, ids[1] ?? ""));
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[2] ?? "", {
        parent_node_id: null,
        position: "after",
      }),
    );
    expect((await read()).map((edge) => edge.node_id)).toEqual([
      ids[0],
      ids[3],
      ids[2],
    ]);
  },
);

integration(
  "moving the head to the bottom is persisted in a fresh read",
  async () => {
    const original = await read();
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[0] ?? "", {
        anchor_edge_id: original[3]?.id,
        parent_node_id: null,
        position: "after",
      }),
    );
    expect((await read()).map((edge) => edge.node_id)).toEqual([
      ...ids.slice(1),
      ids[0],
    ]);
  },
);

integration(
  "an unanchored bottom drop appends and repeated tail drops are no-ops",
  async () => {
    for (let i = 0; i < 2; i++) {
      await db.transaction((tx) =>
        moveNode(tx, workspaceId, ids[0] ?? "", {
          parent_node_id: null,
          position: "after",
        }),
      );
    }
    expect((await read()).map((edge) => edge.node_id)).toEqual([
      ...ids.slice(1),
      ids[0],
    ]);
  },
);

integration(
  "moving between folders preserves both sibling chains",
  async () => {
    for (const id of ids.slice(0, 2)) {
      await db.transaction((tx) =>
        moveNode(tx, workspaceId, id, {
          parent_node_id: folderId,
          position: "after",
        }),
      );
    }
    expect((await read()).map((edge) => edge.node_id)).toEqual(ids.slice(2));
    expect((await read(folderId)).map((edge) => edge.node_id)).toEqual(
      ids.slice(0, 2),
    );
  },
);

integration(
  "deleting a middle page reconnects siblings before its document cascades",
  async () => {
    const documentId = ids[1] ?? "";
    await db.transaction((tx) => deleteDocument(tx, workspaceId, documentId));
    expect((await read()).map((edge) => edge.node_id)).toEqual([
      ids[0],
      ids[2],
      ids[3],
    ]);
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[0] ?? "", {
        parent_node_id: null,
        position: "after",
      }),
    );
    expect((await read()).map((edge) => edge.node_id)).toEqual([
      ids[2],
      ids[3],
      ids[0],
    ]);
  },
);

integration(
  "overlapping root moves preserve a single complete linked list",
  async () => {
    await Promise.all(
      ids.slice(0, 3).map((id) =>
        db.transaction((tx) =>
          moveNode(tx, workspaceId, id, {
            parent_node_id: null,
            position: "after",
          }),
        ),
      ),
    );
    const edges = await read();
    expect(edges).toHaveLength(4);
    expect(new Set(edges.map((edge) => edge.node_id))).toEqual(new Set(ids));
    expect(edges[0]?.node_id).toBe(ids[3]);
  },
);

integration(
  "ancestor reads stay on the owned chain after moves and deletion",
  async () => {
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[0]!, { parent_node_id: folderId }),
    );
    expect(await ancestorNodeIds(db, workspaceId, ids[0]!)).toEqual([
      ids[0],
      folderId,
    ]);
    expect(await ancestorNodeIds(db, crypto.randomUUID(), ids[0]!)).toEqual([]);
    queries.length = 0;
    expect(await ancestorNodeIds(db, workspaceId, folderId)).toEqual([
      folderId,
    ]);
    expect(queries).toHaveLength(1);
    expect(queries[0]).toContain("WITH RECURSIVE");
    await db.transaction((tx) =>
      moveNode(tx, workspaceId, ids[0]!, { parent_node_id: null }),
    );
    expect(await ancestorNodeIds(db, workspaceId, ids[0]!)).toEqual([ids[0]]);
    await db.delete(schema.TreeNode).where(eq(schema.TreeNode.id, folderId));
    expect(await ancestorNodeIds(db, workspaceId, folderId)).toEqual([]);
  },
);

integration("pages and paths are read through nested folders", async () => {
  const { inner, outer } = await db.transaction(async (tx) => {
    const top = { parent_node_id: null };
    const outer = await createFolder(tx, author, "Outer", top);
    const inner = await createFolder(tx, author, "Inner", {
      parent_node_id: outer.node_id,
    });
    for (const [index, id] of ids.slice(0, 3).entries())
      await moveNode(tx, workspaceId, id, {
        parent_node_id: index ? inner.node_id : outer.node_id,
      });
    return { inner, outer };
  });
  // Two pages edited at the same moment must not repeat or go missing.
  await db
    .update(schema.Page)
    .set({ updated_at: "2026-01-01 00:00:00.123456+00" });
  const nodeId = outer.node_id;
  const first = await readNestedPages(db, workspaceId, { limit: 2, nodeId });
  const second = await readNestedPages(db, workspaceId, {
    cursor: first.nextCursor,
    limit: 2,
    nodeId,
  });
  expect([...first.items, ...second.items].map(({ id }) => id)).toEqual(
    ids.slice(0, 3).sort().reverse(),
  );
  expect(second.nextCursor).toBeUndefined();

  const page = ids[1] ?? "";
  expect(await readPath(db, workspaceId, page)).toEqual([
    {
      id: outer.folder.id,
      name: "Outer",
      node_id: nodeId,
      node_type: "folder",
    },
    {
      id: inner.folder.id,
      name: "Inner",
      node_id: inner.node_id,
      node_type: "folder",
    },
    { id: page, name: page, node_id: page, node_type: "page" },
  ]);
  const pages = await readPages(db, workspaceId);
  expect(new Map(pages.map((row) => [row.id, row.folder_name]))).toEqual(
    new Map(
      ids.map((id, index) => [id, ["Outer", "Inner", "Inner"][index] ?? null]),
    ),
  );
  expect(await readPages(db, workspaceId, page)).toHaveLength(1);
});

integration("a folder can't move inside itself", async () => {
  const { inner, outer } = await db.transaction(async (tx) => {
    const outer = await createFolder(tx, author, "Outer", {
      parent_node_id: null,
    });
    const inner = await createFolder(tx, author, "Inner", {
      parent_node_id: outer.node_id,
    });
    return { inner, outer };
  });
  for (const parent_node_id of [outer.node_id, inner.node_id])
    await expect(
      db.transaction((tx) =>
        moveNode(tx, workspaceId, outer.node_id, { parent_node_id }),
      ),
    ).rejects.toThrow("inside itself");
});

integration("a move returns the place to undo it", async () => {
  const id = ids[2] ?? "";
  const { previous } = await db.transaction((tx) =>
    moveNode(tx, workspaceId, id, { parent_node_id: null }),
  );
  expect((await read())[0]?.node_id).toBe(id);
  await db.transaction((tx) => moveNode(tx, workspaceId, id, previous));
  expect((await read()).map((edge) => edge.node_id)).toEqual(ids);
});
