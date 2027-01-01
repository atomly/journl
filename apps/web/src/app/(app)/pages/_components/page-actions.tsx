"use client";

import type { Page } from "@acme/db/schema";
import { useQuery } from "@tanstack/react-query";
import { useRef, useState, useSyncExternalStore } from "react";
import type { PageTitle } from "~/components/editor/page-titles";
import { PageMenu } from "~/components/note-menus";
import { pageName } from "~/lib/page-and-folder-names";
import { useTRPC } from "~/trpc/react";
import { TreeMovePicker } from "~/workspaces/tree-move-picker";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { DeletePageDialog } from "../../@appSidebar/_components/delete-page-button";

/** The menu beside the title, with what the sidebar can do with this page. */
export function PageActions({ page, title }: { page: Page; title: PageTitle }) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const button = useRef<HTMLButtonElement>(null);
  const [asking, setAsking] = useState<"delete" | "move">();
  const readName = () => title.getSnapshot().title;
  const name = useSyncExternalStore(title.subscribe, readName, readName);
  // The header asks the same, and a move anywhere loads it again.
  const { data: path = [] } = useQuery(
    trpc.tree.getAncestorPath.queryOptions({ page_id: page.id }),
  );
  const node = path.at(-1);
  const place = node && {
    node_id: node.node_id,
    parent_node_id: path.at(-2)?.node_id ?? null,
  };
  const close = () => setAsking(undefined);

  return (
    <DeletePageDialog
      finalFocus={button}
      onOpenChange={close}
      open={asking === "delete"}
      page={{ ...page, ...place, title: name }}
    >
      <PageMenu
        ref={button}
        exploreHref={`/w/${workspaceId}/explore/notes/${page.document_id}`}
        onDelete={() => setAsking("delete")}
        onMove={place && (() => setAsking("move"))}
      />
      {place && (
        <TreeMovePicker
          anchor={button.current}
          item={{ ...place, label: pageName(name) }}
          listRef={button}
          onOpenChange={close}
          open={asking === "move"}
          side="bottom"
        />
      )}
    </DeletePageDialog>
  );
}
