import "server-only";
import { and, eq, inArray } from "@acme/db";
import { db } from "@acme/db/client";
import { Folder, Page } from "@acme/db/schema";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { getUser } from "~/auth/server";
import { openWorkspaces } from "~/model/workspace";

/** The signed-in person's workspaces, loaded once for each request. */
export const getWorkspaces = cache(async () => {
  const user = await getUser();
  return await openWorkspaces(db, user.id);
});

/** A link can be older than a move. Open the page or folder where it is now. */
export async function redirectToMovedItem(
  kind: "pages" | "folders",
  id: string,
): Promise<never> {
  const table = kind === "pages" ? Page : Folder;
  const workspaces = await getWorkspaces();
  const [item] = await db
    .select({ workspaceId: table.workspace_id })
    .from(table)
    .where(
      and(
        eq(table.id, id),
        inArray(
          table.workspace_id,
          workspaces.map((workspace) => workspace.id),
        ),
      ),
    );
  if (!item) notFound();
  redirect(`/w/${item.workspaceId}/${kind}/${id}`);
}
