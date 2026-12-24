import { createHash } from "node:crypto";
import { and, eq, inArray, isNull, ne } from "@acme/db";
import { Page, TreeEdge, TreeNode, Workspace } from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { workspaceOwner } from "../../workspaces/server";
import type { TRPCContext } from "../trpc";

type Db = TRPCContext["db"];

/** Call within a transaction, before other owner/document locks or tree reads. */
export async function lockTreeOwner(db: Db, workspaceId: string) {
  await db
    .select({ id: Workspace.id })
    .from(Workspace)
    .where(eq(Workspace.id, workspaceId))
    .for("no key update");
}

export async function detachDocumentPageEdges(
  db: Db,
  documentId: string,
  workspaceId: string,
) {
  await lockTreeOwner(db, workspaceId);
  const pageEdges = await db
    .select({ id: TreeEdge.id })
    .from(TreeEdge)
    .innerJoin(TreeNode, eq(TreeNode.id, TreeEdge.node_id))
    .innerJoin(Page, eq(Page.id, TreeNode.page_id))
    .where(
      and(
        eq(Page.document_id, documentId),
        eq(TreeEdge.workspace_id, workspaceId),
      ),
    );
  for (const edge of pageEdges) {
    await detachEdge({ db, edgeId: edge.id, workspaceId });
  }
}

export const zTreeDestination = z.object({
  anchor_edge_id: z.uuid().optional(),
  parent_node_id: z.uuid().nullable(),
  position: z.enum(["before", "after"]).optional(),
});
export type TreeDestination = z.infer<typeof zTreeDestination>;

type OrderedEdge = Pick<
  typeof TreeEdge.$inferSelect,
  "id" | "next_edge_id" | "node_id" | "parent_node_id" | "prev_edge_id"
>;

/** Where an edge is, as the destination that puts it back there. */
export function placeOf(edge: OrderedEdge): TreeDestination {
  if (!edge.prev_edge_id) return { parent_node_id: edge.parent_node_id };
  return {
    anchor_edge_id: edge.prev_edge_id,
    parent_node_id: edge.parent_node_id,
    position: "after",
  };
}

function orderSiblingEdges(edges: OrderedEdge[]) {
  const byId = new Map(edges.map((edge) => [edge.id, edge]));
  const visited = new Set<string>();
  const ordered: OrderedEdge[] = [];
  // Preserve intact strands, including multiple heads left by old cascade deletes.
  for (const start of [
    ...edges.filter((edge) => edge.prev_edge_id === null),
    ...edges,
  ]) {
    let edge: OrderedEdge | undefined = start;
    while (edge && !visited.has(edge.id)) {
      visited.add(edge.id);
      ordered.push(edge);
      edge = edge.next_edge_id ? byId.get(edge.next_edge_id) : undefined;
    }
  }
  return ordered;
}

async function repairSiblingOrder(
  db: Db,
  workspaceId: string,
  parentNodeId: string | null,
  excludeEdgeId?: string,
) {
  const edges = await db
    .select()
    .from(TreeEdge)
    .where(
      and(
        eq(TreeEdge.workspace_id, workspaceId),
        parentNodeId === null
          ? isNull(TreeEdge.parent_node_id)
          : eq(TreeEdge.parent_node_id, parentNodeId),
        excludeEdgeId ? ne(TreeEdge.id, excludeEdgeId) : undefined,
      ),
    )
    .orderBy(TreeEdge.created_at, TreeEdge.id);
  const ordered = orderSiblingEdges(edges);
  if (
    ordered.every(
      (edge, index) =>
        edge.prev_edge_id === (ordered[index - 1]?.id ?? null) &&
        edge.next_edge_id === (ordered[index + 1]?.id ?? null),
    )
  )
    return;

  // Clear both directions first to respect the immediate unique-pointer indexes.
  await db
    .update(TreeEdge)
    .set({ next_edge_id: null, prev_edge_id: null })
    .where(
      and(
        eq(TreeEdge.workspace_id, workspaceId),
        inArray(
          TreeEdge.id,
          ordered.map((edge) => edge.id),
        ),
      ),
    );
  for (const [index, edge] of ordered.entries()) {
    await db
      .update(TreeEdge)
      .set({
        next_edge_id: ordered[index + 1]?.id ?? null,
        prev_edge_id: ordered[index - 1]?.id ?? null,
      })
      .where(
        and(eq(TreeEdge.id, edge.id), eq(TreeEdge.workspace_id, workspaceId)),
      );
  }
}

async function getNodeById({
  db,
  nodeId,
  workspaceId,
}: {
  db: Db;
  nodeId: string;
  workspaceId: string;
}) {
  return await db.query.TreeNode.findFirst({
    where: { id: nodeId, workspace_id: workspaceId },
  });
}

async function getEdgeById({
  db,
  edgeId,
  workspaceId,
}: {
  db: Db;
  edgeId: string;
  workspaceId: string;
}) {
  return await db.query.TreeEdge.findFirst({
    where: { id: edgeId, workspace_id: workspaceId },
  });
}

async function findHeadEdge({
  db,
  excludeEdgeId,
  parentNodeId,
  workspaceId,
}: {
  db: Db;
  excludeEdgeId?: string;
  parentNodeId: string | null;
  workspaceId: string;
}) {
  return await db.query.TreeEdge.findFirst({
    columns: {
      id: true,
    },
    where: {
      parent_node_id: parentNodeId ?? { isNull: true },
      prev_edge_id: { isNull: true },
      workspace_id: workspaceId,
      ...(excludeEdgeId ? { id: { ne: excludeEdgeId } } : {}),
    },
  });
}

async function assertDestinationParent({
  db,
  parentNodeId,
  workspaceId,
}: {
  db: Db;
  parentNodeId: string | null;
  workspaceId: string;
}) {
  if (!parentNodeId) {
    return;
  }

  const parent = await getNodeById({
    db,
    nodeId: parentNodeId,
    workspaceId,
  });

  if (!parent) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Destination parent node not found",
    });
  }

  if (parent.node_type !== "folder") {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Destination parent node must be a folder",
    });
  }
}

async function writeEdgePlacement({
  db,
  edgeId,
  nodeId,
  parentNodeId,
  prevEdgeId,
  nextEdgeId,
  workspaceId,
}: {
  db: Db;
  edgeId?: string;
  nodeId: string;
  parentNodeId: string | null;
  prevEdgeId: string | null;
  nextEdgeId: string | null;
  workspaceId: string;
}) {
  if (edgeId) {
    const [updatedEdge] = await db
      .update(TreeEdge)
      .set({
        next_edge_id: nextEdgeId,
        node_id: nodeId,
        parent_node_id: parentNodeId,
        prev_edge_id: prevEdgeId,
      })
      .where(
        and(eq(TreeEdge.id, edgeId), eq(TreeEdge.workspace_id, workspaceId)),
      )
      .returning();

    if (!updatedEdge) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Edge not found",
      });
    }

    return updatedEdge;
  }

  const [insertedEdge] = await db
    .insert(TreeEdge)
    .values({
      next_edge_id: nextEdgeId,
      node_id: nodeId,
      parent_node_id: parentNodeId,
      prev_edge_id: prevEdgeId,
      user_id: workspaceOwner(workspaceId),
      workspace_id: workspaceId,
    })
    .returning();

  if (!insertedEdge) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Failed to place tree edge",
    });
  }

  return insertedEdge;
}

export async function insertEdgeAtPosition(
  input: Parameters<typeof insertPreparedEdge>[0],
) {
  await lockTreeOwner(input.db, input.workspaceId);
  await assertDestinationParent({
    db: input.db,
    parentNodeId: input.parentNodeId,
    workspaceId: input.workspaceId,
  });
  await repairSiblingOrder(
    input.db,
    input.workspaceId,
    input.parentNodeId,
    input.edgeId,
  );
  return insertPreparedEdge(input);
}

async function insertPreparedEdge({
  anchorEdgeId,
  db,
  edgeId,
  nodeId,
  parentNodeId,
  position = "before",
  workspaceId,
}: {
  anchorEdgeId?: string;
  db: Db;
  edgeId?: string;
  nodeId: string;
  parentNodeId: string | null;
  position?: "after" | "before";
  workspaceId: string;
}) {
  let placingEdgeId = edgeId;
  if (!placingEdgeId) {
    const [insertedEdge] = await db
      .insert(TreeEdge)
      .values({
        next_edge_id: null,
        node_id: nodeId,
        parent_node_id: parentNodeId,
        prev_edge_id: null,
        user_id: workspaceOwner(workspaceId),
        workspace_id: workspaceId,
      })
      .returning({
        id: TreeEdge.id,
      });

    if (!insertedEdge) {
      throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Failed to initialize tree edge",
      });
    }

    placingEdgeId = insertedEdge.id;
  }

  if (!anchorEdgeId) {
    const boundaryEdge =
      position === "after"
        ? await db.query.TreeEdge.findFirst({
            columns: { id: true },
            where: {
              id: { ne: placingEdgeId },
              next_edge_id: { isNull: true },
              parent_node_id: parentNodeId ?? { isNull: true },
              workspace_id: workspaceId,
            },
          })
        : await findHeadEdge({
            db,
            excludeEdgeId: placingEdgeId,
            parentNodeId,
            workspaceId,
          });

    if (boundaryEdge) {
      await db
        .update(TreeEdge)
        .set({
          ...(position === "after"
            ? { next_edge_id: placingEdgeId }
            : { prev_edge_id: placingEdgeId }),
        })
        .where(
          and(
            eq(TreeEdge.id, boundaryEdge.id),
            eq(TreeEdge.workspace_id, workspaceId),
          ),
        );
    }

    return await writeEdgePlacement({
      db,
      edgeId: placingEdgeId,
      nextEdgeId: position === "after" ? null : (boundaryEdge?.id ?? null),
      nodeId,
      parentNodeId,
      prevEdgeId: position === "after" ? (boundaryEdge?.id ?? null) : null,
      workspaceId,
    });
  }

  const anchorEdge = await getEdgeById({
    db,
    edgeId: anchorEdgeId,
    workspaceId,
  });

  if (!anchorEdge) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Anchor edge not found",
    });
  }

  if (edgeId && anchorEdge.id === edgeId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Anchor edge must differ from moving edge",
    });
  }

  if (anchorEdge.parent_node_id !== parentNodeId) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Anchor edge parent does not match destination",
    });
  }

  if (position === "before") {
    if (anchorEdge.prev_edge_id) {
      await db
        .update(TreeEdge)
        .set({
          next_edge_id: placingEdgeId,
        })
        .where(
          and(
            eq(TreeEdge.id, anchorEdge.prev_edge_id),
            eq(TreeEdge.workspace_id, workspaceId),
          ),
        );
    }

    await db
      .update(TreeEdge)
      .set({
        prev_edge_id: placingEdgeId,
      })
      .where(
        and(
          eq(TreeEdge.id, anchorEdge.id),
          eq(TreeEdge.workspace_id, workspaceId),
        ),
      );

    return await writeEdgePlacement({
      db,
      edgeId: placingEdgeId,
      nextEdgeId: anchorEdge.id,
      nodeId,
      parentNodeId,
      prevEdgeId: anchorEdge.prev_edge_id ?? null,
      workspaceId,
    });
  }

  if (anchorEdge.next_edge_id) {
    await db
      .update(TreeEdge)
      .set({
        prev_edge_id: placingEdgeId,
      })
      .where(
        and(
          eq(TreeEdge.id, anchorEdge.next_edge_id),
          eq(TreeEdge.workspace_id, workspaceId),
        ),
      );
  }

  await db
    .update(TreeEdge)
    .set({
      next_edge_id: placingEdgeId,
    })
    .where(
      and(
        eq(TreeEdge.id, anchorEdge.id),
        eq(TreeEdge.workspace_id, workspaceId),
      ),
    );

  return await writeEdgePlacement({
    db,
    edgeId: placingEdgeId,
    nextEdgeId: anchorEdge.next_edge_id ?? null,
    nodeId,
    parentNodeId,
    prevEdgeId: anchorEdge.id,
    workspaceId,
  });
}

export async function detachEdge({
  db,
  edgeId,
  workspaceId,
}: {
  db: Db;
  edgeId: string;
  workspaceId: string;
}) {
  await lockTreeOwner(db, workspaceId);
  const edge = await getEdgeById({
    db,
    edgeId,
    workspaceId,
  });

  if (!edge) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Tree edge not found",
    });
  }

  await repairSiblingOrder(db, workspaceId, edge.parent_node_id);
  const currentEdge = (await getEdgeById({ db, edgeId, workspaceId })) ?? edge;

  return detachPreparedEdge(db, currentEdge, workspaceId);
}

async function detachPreparedEdge(
  db: Db,
  currentEdge: OrderedEdge,
  workspaceId: string,
) {
  const edgeId = currentEdge.id;

  await db
    .update(TreeEdge)
    .set({
      next_edge_id: null,
      parent_node_id: null,
      prev_edge_id: null,
    })
    .where(
      and(eq(TreeEdge.id, edgeId), eq(TreeEdge.workspace_id, workspaceId)),
    );

  if (currentEdge.prev_edge_id) {
    await db
      .update(TreeEdge)
      .set({
        next_edge_id: currentEdge.next_edge_id,
      })
      .where(
        and(
          eq(TreeEdge.id, currentEdge.prev_edge_id),
          eq(TreeEdge.workspace_id, workspaceId),
        ),
      );
  }

  if (currentEdge.next_edge_id) {
    await db
      .update(TreeEdge)
      .set({
        prev_edge_id: currentEdge.prev_edge_id,
      })
      .where(
        and(
          eq(TreeEdge.id, currentEdge.next_edge_id),
          eq(TreeEdge.workspace_id, workspaceId),
        ),
      );
  }

  // Steps 4-5: Clean up any remaining stale references to the detached edge.
  // In clean data these match zero rows. With bidirectional inconsistencies,
  // they prevent cascading self-reference / unique constraint violations during moveItem.

  // Step 4: Null out stale next_edge_id pointing to detached edge
  await db
    .update(TreeEdge)
    .set({ next_edge_id: null })
    .where(
      and(
        eq(TreeEdge.next_edge_id, edgeId),
        eq(TreeEdge.workspace_id, workspaceId),
      ),
    );

  // Step 5: Null out stale prev_edge_id pointing to detached edge
  await db
    .update(TreeEdge)
    .set({ prev_edge_id: null })
    .where(
      and(
        eq(TreeEdge.prev_edge_id, edgeId),
        eq(TreeEdge.workspace_id, workspaceId),
      ),
    );

  return currentEdge;
}

async function isNodeDescendantOf({
  db,
  maybeDescendantNodeId,
  maybeAncestorNodeId,
  workspaceId,
}: {
  db: Db;
  maybeDescendantNodeId: string;
  maybeAncestorNodeId: string;
  workspaceId: string;
}) {
  let currentNodeId: string | null = maybeDescendantNodeId;
  const visited = new Set<string>();

  while (currentNodeId) {
    if (currentNodeId === maybeAncestorNodeId) {
      return true;
    }

    if (visited.has(currentNodeId)) {
      return true;
    }
    visited.add(currentNodeId);

    const parentEdge:
      | Pick<typeof TreeEdge.$inferSelect, "parent_node_id">
      | undefined = await db.query.TreeEdge.findFirst({
      columns: {
        parent_node_id: true,
      },
      where: { node_id: currentNodeId, workspace_id: workspaceId },
    });

    currentNodeId = parentEdge?.parent_node_id ?? null;
  }

  return false;
}

/** @returns Its edge, and the place it had before. */
export async function moveNode({
  db,
  destination,
  nodeId,
  workspaceId,
}: {
  db: Db;
  destination: TreeDestination;
  nodeId: string;
  workspaceId: string;
}) {
  await lockTreeOwner(db, workspaceId);
  const node = await getNodeById({
    db,
    nodeId,
    workspaceId,
  });

  if (!node) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Tree node not found",
    });
  }

  let existingEdge = await db.query.TreeEdge.findFirst({
    where: { node_id: nodeId, workspace_id: workspaceId },
  });

  if (!existingEdge) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Tree node edge not found",
    });
  }

  await repairSiblingOrder(db, workspaceId, existingEdge.parent_node_id);
  existingEdge =
    (await getEdgeById({ db, edgeId: existingEdge.id, workspaceId })) ??
    existingEdge;
  const previous = placeOf(existingEdge);

  if (node.node_type === "folder" && destination.parent_node_id) {
    if (destination.parent_node_id === nodeId) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "A folder cannot be moved into itself",
      });
    }

    const destinationIsDescendant = await isNodeDescendantOf({
      db,
      maybeAncestorNodeId: nodeId,
      maybeDescendantNodeId: destination.parent_node_id,
      workspaceId,
    });

    if (destinationIsDescendant) {
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: "A folder cannot be moved into one of its descendants",
      });
    }
  }

  const isNoopMove =
    !destination.anchor_edge_id &&
    existingEdge.parent_node_id === destination.parent_node_id &&
    (destination.position === "after"
      ? existingEdge.next_edge_id === null
      : existingEdge.prev_edge_id === null);
  if (isNoopMove) {
    return { edge: existingEdge, previous };
  }

  if (destination.anchor_edge_id) {
    const anchorEdge = await getEdgeById({
      db,
      edgeId: destination.anchor_edge_id,
      workspaceId,
    });

    if (!anchorEdge) {
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Anchor edge not found",
      });
    }

    if (
      anchorEdge.parent_node_id === destination.parent_node_id &&
      existingEdge.parent_node_id === destination.parent_node_id
    ) {
      if (
        destination.position === "before" &&
        (existingEdge.next_edge_id === anchorEdge.id ||
          existingEdge.id === anchorEdge.id)
      ) {
        return { edge: existingEdge, previous };
      }

      if (
        destination.position === "after" &&
        (existingEdge.prev_edge_id === anchorEdge.id ||
          existingEdge.id === anchorEdge.id)
      ) {
        return { edge: existingEdge, previous };
      }
    }
  }

  await assertDestinationParent({
    db,
    parentNodeId: destination.parent_node_id,
    workspaceId,
  });
  if (destination.parent_node_id !== existingEdge.parent_node_id) {
    await repairSiblingOrder(db, workspaceId, destination.parent_node_id);
  }
  await detachPreparedEdge(db, existingEdge, workspaceId);

  const edge = await insertPreparedEdge({
    anchorEdgeId: destination.anchor_edge_id,
    db,
    edgeId: existingEdge.id,
    nodeId,
    parentNodeId: destination.parent_node_id,
    position: destination.position,
    workspaceId,
  });
  return { edge, previous };
}

export async function orderedChildren({
  cursorEdgeId,
  db,
  limit,
  parentNodeId,
  workspaceId,
}: {
  cursorEdgeId?: string;
  db: Db;
  limit: number;
  parentNodeId: string | null;
  workspaceId: string;
}) {
  const edges = await db
    .select({
      id: TreeEdge.id,
      next_edge_id: TreeEdge.next_edge_id,
      node_id: TreeEdge.node_id,
      parent_node_id: TreeEdge.parent_node_id,
      prev_edge_id: TreeEdge.prev_edge_id,
    })
    .from(TreeEdge)
    .where(
      and(
        eq(TreeEdge.workspace_id, workspaceId),
        parentNodeId === null
          ? isNull(TreeEdge.parent_node_id)
          : eq(TreeEdge.parent_node_id, parentNodeId),
      ),
    )
    .orderBy(TreeEdge.created_at, TreeEdge.id);

  const ordered = orderSiblingEdges(edges);
  return paginateOrderedEdges(ordered, cursorEdgeId, limit);
}

/** Cursor revision detects changes between requests, including moves in another tab. */
export function paginateOrderedEdges<T extends { id: string }>(
  ordered: T[],
  cursor: string | undefined,
  limit: number,
) {
  const revision = createHash("sha256")
    .update(ordered.map((edge) => edge.id).join(","))
    .digest("hex");
  const [edgeId, cursorRevision] = cursor?.split("|") ?? [];
  const cursorIndex = edgeId
    ? ordered.findIndex((edge) => edge.id === edgeId)
    : -1;
  const resetRequired =
    !!cursor &&
    (cursorIndex < 0 || (!!cursorRevision && cursorRevision !== revision));
  const startIndex = cursor && !resetRequired ? cursorIndex + 1 : 0;
  const paginated = ordered.slice(startIndex, startIndex + limit + 1);
  const hasNextPage = paginated.length > limit;
  const items = hasNextPage ? paginated.slice(0, limit) : paginated;

  return {
    edges: items,
    nextCursor: hasNextPage ? `${items.at(-1)?.id}|${revision}` : undefined,
    resetRequired,
  };
}
