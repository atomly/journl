"use client";
import type { Page } from "@acme/db/schema";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import {
  updateNode,
  updatePageTitleInNestedPages,
} from "~/trpc/cache/tree-cache";
import { useTRPC, useTRPCClient } from "~/trpc/react";
import { workspacePath } from "~/workspaces/paths";
import { useEditorWrites } from "./editor-writes";
import { PageTitleWrite } from "./page-title-write";

/**
 * Get the title editor of a page. It outlives the page view until the title is
 * saved, and keeps the sidebar and reference previews in step with it.
 */
export function usePageTitle(page: Page) {
  const writes = useEditorWrites();
  const trpc = useTRPC();
  const api = useTRPCClient();
  const queryClient = useQueryClient();
  const [write] = useState(() => {
    if (!writes) throw new Error("Page titles require an editor owner");
    const href = workspacePath(`/pages/${page.id}`, page.workspace_id);
    return (
      writes.titles.get(href) ??
      new PageTitleWrite(
        writes.titleFor(href, {
          title: page.title,
          updated_at: page.updated_at,
        }),
        async (title, expected) => {
          const saved = await api.pages.updateTitle.mutate({
            expected_updated_at: expected.updated_at,
            id: page.id,
            title,
          });
          return { title: saved.title, updated_at: saved.updated_at };
        },
        async () => {
          const saved = await api.pages.getById.query({ id: page.id });
          if (!saved) throw new Error("Page not found");
          return { title: saved.title, updated_at: saved.updated_at };
        },
        (write) => {
          writes.trackTitle(href, write);
          if (write.getSnapshot().state !== "saved") return;
          const saved = write.acknowledged;
          queryClient.setQueryData(
            trpc.pages.getById.queryKey({ id: page.id }),
            (old) =>
              old
                ? {
                    ...old,
                    title: saved.title,
                    updated_at: saved.updated_at,
                  }
                : old,
          );
          if (page.node_id)
            updateNode({
              nodeId: page.node_id,
              queryClient,
              queryFilter: trpc.tree.getChildrenPaginated.infiniteQueryFilter(),
              updater: (item) =>
                item.kind === "page"
                  ? {
                      ...item,
                      page: {
                        ...item.page,
                        title: saved.title,
                        updated_at: saved.updated_at,
                      },
                    }
                  : item,
            });
          updatePageTitleInNestedPages({
            pageId: page.id,
            queryClient,
            queryFilter:
              trpc.tree.getNestedPagesPaginated.infiniteQueryFilter(),
            title: saved.title,
          });
          invalidateDocumentReferences(queryClient, trpc);
        },
      )
    );
  });
  useEffect(() => () => void write.flush(), [write]);
  return write;
}
