import "server-only";
import type { RequestContext } from "@mastra/core/request-context";
import { headers } from "next/headers";
import { auth } from "~/auth/server";
import { apiRouter, createTRPCContext } from "~/trpc";
import type { WorkspaceScope } from "../workspace-scope";

/**
 * What a tool may read. The person chose the workspaces when they sent the
 * message, and the API checks them again. The model has no say in it, even if
 * it knows the ID of a note somewhere else.
 *
 * @returns Nothing when no workspace was chosen.
 */
export async function workspaceReader(context?: RequestContext) {
  const scope = context?.get<"workspace", WorkspaceScope>("workspace");
  const owner = context?.get<"researchUserId", string>("researchUserId");
  if (!scope || !owner) throw new Error("Missing chat workspace scope.");
  if (!scope.sources.length) return;
  const ctx = await createTRPCContext({
    auth,
    headers: await headers(),
    workspaceId: scope.active.id,
  });
  if (ctx.session?.user.id !== owner)
    throw new Error("The signed-in account changed.");
  return {
    api: apiRouter.createCaller(ctx),
    readFrom: scope.sources.map((source) => source.id),
  };
}
