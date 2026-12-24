import { and, eq, inArray } from "@acme/db";
import { db } from "@acme/db/client";
import { Document, ExploreCluster, Folder, Page } from "@acme/db/schema";
import { notFound, redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod/v4";
import { withAuth } from "~/app/_guards/page-guards";
import { getUser } from "~/auth/server";
import { workspacePath } from "./paths";
import { listWorkspaces } from "./server";

type Section = "journal" | "library" | "pages" | "folders" | "explore";
type Search = Record<string, string | string[] | undefined>;

export const routeWorkspaces = cache(async () => {
  const user = await getUser();
  return listWorkspaces(db, user.id);
});

function withSearch(path: string, search: Search) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(search)) {
    if (Array.isArray(value)) {
      for (const item of value) query.append(key, item);
    } else if (value !== undefined) query.append(key, value);
  }
  return query.size ? `${path}?${query}` : path;
}

async function currentHome(
  table: typeof Document | typeof ExploreCluster | typeof Folder | typeof Page,
  value: unknown,
) {
  const id = z.uuid().safeParse(value);
  if (!id.success) notFound();
  const ids = (await routeWorkspaces()).map((workspace) => workspace.id);
  const [home] = await db
    .select({ workspaceId: table.workspace_id })
    .from(table)
    .where(and(eq(table.id, id.data), inArray(table.workspace_id, ids)))
    .limit(1);
  if (!home) notFound();
  return home.workspaceId;
}

/** A stale link follows a move only after checking access to the actual destination. */
export async function redirectMovedItem(
  kind: "pages" | "folders",
  id: string,
  previous: string,
  search: Search,
): Promise<never> {
  const home = await currentHome(kind === "pages" ? Page : Folder, id);
  if (home === previous) notFound();
  redirect(workspacePath(withSearch(`/${kind}/${id}`, search), home));
}

/** Dated links predate workspaces and must never resolve to a different day's writing. */
export function legacyPage(section: Section) {
  return withAuth(async function LegacyPage({
    params,
    searchParams,
  }: {
    params: Promise<{ parts?: string[] }>;
    searchParams: Promise<Search>;
  }) {
    const [{ parts = [] }, search, spaces] = await Promise.all([
      params,
      searchParams,
      routeWorkspaces(),
    ]);
    const [first, second, third] = parts;
    let workspaceId: string | undefined;

    if (section === "folders" || (section === "pages" && parts.length)) {
      if (parts.length !== 1) notFound();
      workspaceId = await currentHome(
        section === "pages" ? Page : Folder,
        first,
      );
    } else if (section === "journal" && parts.length) {
      if (parts.length !== 1 || !z.iso.date().safeParse(first).success)
        notFound();
      workspaceId = spaces.find((space) => space.isOriginal)?.id;
    } else if (section === "explore" && parts.length) {
      if (first === "notes" && parts.length === 2)
        workspaceId = await currentHome(Document, second);
      else if (
        first === "clusters" &&
        (parts.length === 2 || (parts.length === 3 && third === "sources"))
      ) {
        workspaceId = await currentHome(ExploreCluster, second);
      } else notFound();
    } else if (
      section === "explore" &&
      z.uuid().safeParse(search.documentId).success
    ) {
      workspaceId = await currentHome(Document, search.documentId);
    } else {
      const latest = spaces.reduce<(typeof spaces)[number] | undefined>(
        (last, item) =>
          !last ||
          (item.lastUsedAt?.getTime() ?? 0) > (last.lastUsedAt?.getTime() ?? 0)
            ? item
            : last,
        undefined,
      );
      workspaceId = latest?.id;
    }

    if (!workspaceId) notFound();
    const path = ["", section, ...parts].join("/");
    redirect(workspacePath(withSearch(path, search), workspaceId));
  });
}
