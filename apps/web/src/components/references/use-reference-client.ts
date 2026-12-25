"use client";
import type {
  KnownPreview,
  ReferenceClient,
  ReferencePreviewData,
  ReferenceTarget,
} from "@acme/references";
import {
  type QueryKey,
  QueryObserver,
  queryOptions,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceRouter } from "~/workspaces/navigation";
import { withinWorkspace } from "~/workspaces/paths";

/** App-owned queries and navigation; editor packages receive only this interface. */
export function useReferenceClient(): ReferenceClient {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useWorkspaceRouter();
  return useMemo<ReferenceClient>(() => {
    const loadWhole = (target: ReferenceTarget) =>
      queryClient.fetchQuery({
        ...trpc.references.getPreviews.queryOptions({ targets: [target] }),
        staleTime: 0,
      });
    /**
     * What a reference shows, which can be just the name. Others, such as
     * Explore, read `getPreviews` and expect a whole preview there. The key
     * starts with the one of `getPreviews`, so both are invalidated together.
     */
    const shownPreview = (target: ReferenceTarget) =>
      queryOptions({
        queryFn: () => loadWhole(target),
        queryKey: [
          ...trpc.references.getPreviews.queryKey({ targets: [target] }),
          "shown",
        ],
        staleTime: 30_000,
      });
    const readPreview = (target: ReferenceTarget, known?: KnownPreview) => {
      const whole = trpc.references.getPreviews.queryKey({ targets: [target] });
      const shown = shownPreview(target).queryKey;
      const readAt = (queryKey: QueryKey) =>
        queryClient.getQueryState(queryKey)?.dataUpdatedAt ?? -1;
      const cached = (
        readAt(shown) >= readAt(whole)
          ? queryClient.getQueryData(shown)
          : queryClient.getQueryData(whole)
      )?.items[0]?.preview;
      return known && isNewer(known.preview, cached) ? known.preview : cached;
    };
    const keepPreview = (
      target: ReferenceTarget,
      { preview, readAt }: KnownPreview,
    ) =>
      queryClient.setQueryData(
        shownPreview(target).queryKey,
        { items: [{ preview, target }] },
        { updatedAt: readAt },
      );
    return {
      async loadEmbedContent(target, cursor) {
        const result = await queryClient.fetchQuery({
          ...trpc.references.getEmbedContent.queryOptions({
            cursor,
            targets: [target],
          }),
          staleTime: 30_000,
        });
        const item = result.items[0];
        if (item?.status !== "ready") return { status: "unavailable" };
        return {
          ...item,
          nextCursor: result.nextCursor,
        };
      },
      async loadPreview(target) {
        const whole = await loadWhole(target);
        // Other references to the same note show it too.
        queryClient.setQueryData(shownPreview(target).queryKey, whole);
        return whole.items[0]?.preview ?? { status: "unavailable" };
      },
      openTarget(target: ReferenceTarget, href?: string) {
        if (target.kind === "external") {
          window.open(target.url, "_blank", "noopener,noreferrer");
        } else {
          const navigate = (destination: string | undefined) => {
            if (!destination) return;
            try {
              const route = new URL(destination, window.location.origin);
              if (
                route.origin === window.location.origin &&
                /^\/(pages\/[0-9a-f-]{36}|journal\/\d{4}-\d{2}-\d{2})\/?$/i.test(
                  withinWorkspace(route.pathname),
                )
              )
                router.push(`${route.pathname}${route.search}${route.hash}`);
            } catch {
              /* Unavailable routes do not navigate. */
            }
          };
          if (href) navigate(href);
          else
            void queryClient
              .fetchQuery(
                trpc.references.getPreviews.queryOptions({ targets: [target] }),
              )
              .then(({ items }) => {
                const preview = items[0]?.preview;
                if (preview?.status === "ready") navigate(preview.href);
              })
              .catch(() => {});
        }
      },
      readPreview,
      async resolveUrl(url) {
        const parsed = new URL(url, window.location.origin);
        const value =
          parsed.origin === window.location.origin
            ? `${parsed.pathname}${parsed.search}${parsed.hash}`
            : parsed.href;
        const result = await queryClient.fetchQuery(
          trpc.references.resolveUrls.queryOptions({ urls: [value] }),
        );
        // The new reference shows its name as soon as it has its target.
        for (const { preview, target } of result.items)
          if (target) keepPreview(target, { preview, readAt: Date.now() });
        return result;
      },
      subscribeEmbedContent(target, cursor, listener) {
        const observer = new QueryObserver(queryClient, {
          ...trpc.references.getEmbedContent.queryOptions({
            cursor,
            targets: [target],
          }),
          staleTime: 30_000,
        });
        const receive = (
          result: ReturnType<typeof observer.getCurrentResult>,
        ) => {
          if (result.data) {
            const item = result.data.items[0];
            listener(
              item?.status === "ready"
                ? { ...item, nextCursor: result.data.nextCursor }
                : { status: "unavailable" },
            );
          } else if (result.isError) listener(null);
        };
        const unsubscribe = observer.subscribe(receive);
        receive(observer.getCurrentResult());
        return () => {
          unsubscribe();
          observer.destroy();
        };
      },
      subscribePreview(target, listener, known) {
        if (known && readPreview(target, known) === known.preview)
          keepPreview(target, known);
        const observer = new QueryObserver(queryClient, shownPreview(target));
        const unsubscribe = observer.subscribe((result) => {
          if (result.data)
            listener(
              result.data.items[0]?.preview ?? { status: "unavailable" },
            );
          else if (result.isError) listener({ status: "unavailable" });
        });
        const result = observer.getCurrentResult();
        if (result.data)
          listener(result.data.items[0]?.preview ?? { status: "unavailable" });
        return () => {
          unsubscribe();
          observer.destroy();
        };
      },
    };
  }, [queryClient, router, trpc]);
}

/** Whether a preview that came with a note replaces the cached one. */
function isNewer(known: ReferencePreviewData, cached?: ReferencePreviewData) {
  if (!cached) return true;
  return (known.metadataUpdatedAt ?? "") > (cached.metadataUpdatedAt ?? "");
}
