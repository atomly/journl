import "server-only";
import { and, eq, inArray } from "@acme/db";
import { Document } from "@acme/db/schema";
import type { RequestContext } from "@mastra/core/request-context";
import { headers } from "next/headers";
import { auth } from "~/auth/server";
import { apiRouter, createTRPCContext } from "~/trpc";
import { listWorkspaces } from "~/workspaces/server";
import type { WorkspaceScope } from "../workspace-scope";

/** The model cannot choose a workspace, even by passing a known document ID.
 * Check access again for each tool and keep the source set fixed for the run. */
export async function workspaceReader(
  context?: RequestContext,
  documentId?: string,
) {
  const scope = context?.get<"workspace", WorkspaceScope>("workspace");
  const owner = context?.get<"researchUserId", string>("researchUserId");
  if (!scope || !owner) throw new Error("Missing chat workspace scope.");
  if (!scope.sources.length) return;
  const requestHeaders = new Headers(await headers());
  const ctx = await createTRPCContext({ auth, headers: requestHeaders });
  if (ctx.session?.user.id !== owner)
    throw new Error("The signed-in account changed.");
  const current = await listWorkspaces(ctx.db, owner);
  const readWorkspaceIds = scope.sources.map((source) => source.id);
  if (!readWorkspaceIds.every((id) => current.some((space) => space.id === id)))
    throw new Error("A workspace is no longer available.");
  // Reference traversal has one seed, so constrain its local joins to that tree.
  const workspaceId = documentId
    ? (
        await ctx.db
          .select({ id: Document.workspace_id })
          .from(Document)
          .where(
            and(
              eq(Document.id, documentId),
              eq(Document.user_id, owner),
              inArray(Document.workspace_id, readWorkspaceIds),
            ),
          )
          .limit(1)
      )[0]?.id
    : readWorkspaceIds[0];
  if (!workspaceId) return;
  requestHeaders.set("x-workspace-id", workspaceId);
  return apiRouter.createCaller({
    ...ctx,
    headers: requestHeaders,
    readWorkspaceIds,
    workspaceId,
  });
}
