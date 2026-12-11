"use client";

import type { Page } from "@acme/db/schema";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState } from "react";
import { useDraftSession } from "~/components/editor/draft-sessions-provider";
import { invalidateDocumentReferences } from "~/components/references/invalidate-document-references";
import {
  updateNode,
  updatePageTitleInNestedPages,
} from "~/trpc/cache/tree-cache";
import { useTRPC, useTRPCClient } from "~/trpc/react";
import { DocumentDraft, type DraftInitial } from "./document-draft";
import { useDraftActivity } from "./draft-activity-provider";

export type PageDraft = DocumentDraft<Page>;
const Context = createContext<{
  drafts: Map<string, PageDraft>;
  create: (page: Page, initial: DraftInitial) => PageDraft;
} | null>(null);

export function PageDraftsProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [local] = useState(() => new Map<string, PageDraft>());
  const drafts = useDraftSession()?.pages ?? local;
  const trpc = useTRPC();
  const api = useTRPCClient();
  const queryClient = useQueryClient();
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if ([...drafts.values()].some((draft) => draft.hasUnsavedChanges())) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => window.removeEventListener("beforeunload", beforeUnload);
  }, [drafts]);
  return (
    <Context.Provider
      value={{
        create: (page, initial) =>
          new DocumentDraft<Page>(
            initial,
            async (input) => {
              if (
                input.transactions.length ||
                input.title === undefined ||
                input.expectedTitle === undefined
              )
                throw new Error(
                  "Collaborative page title saves cannot change the body.",
                );
              return api.pages.updateTitle.mutate({
                expected_updated_at:
                  input.expected_updated_at ?? page.updated_at,
                expectedTitle: input.expectedTitle,
                id: page.id,
                title: input.title,
              });
            },
            async () => {
              const saved = await queryClient.fetchQuery({
                ...trpc.pages.getById.queryOptions({ id: page.id }),
                staleTime: 0,
              });
              if (!saved)
                throw new Error(
                  "This page was deleted. Download your draft to keep it.",
                );
              return { ...saved, blocks: undefined };
            },
            (saved) => {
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
                  queryFilter:
                    trpc.tree.getChildrenPaginated.infiniteQueryFilter(),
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
            true,
          ),
        drafts,
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function usePageTitleDraft(page: Page, initial: DraftInitial) {
  const context = useContext(Context);
  if (!context) throw new Error("Page editors require PageDraftsProvider");
  const key = `page-title:${page.id}`;
  const [draft] = useState(() => {
    const retained = context.drafts.get(key);
    if (retained && !retained.canUseServerSnapshot(initial)) return retained;
    return context.create(page, initial);
  });
  return draft;
}

export const PageEditorDraftContext = createContext<PageDraft | null>(null);
export function usePageEditorDraft() {
  const draft = useContext(PageEditorDraftContext);
  if (!draft) throw new Error("Page title requires a page editor");
  const context = useContext(Context);
  const activity = useDraftActivity();
  return {
    draft,
    retainDraft: (id: string) => {
      const key = `page-title:${id}`;
      context?.drafts.set(key, draft);
      activity?.register({
        draft,
        href: `/pages/${id}`,
        key,
        label: draft.getSnapshot().title || "Untitled page",
      });
    },
  };
}
