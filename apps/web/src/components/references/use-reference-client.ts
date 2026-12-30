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
import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { noteRoute } from "~/references/note-route";
import { useTRPC } from "~/trpc/react";
import { keepPreview, shownPreviewKey } from "./shown-preview";

/** App-owned queries and navigation; editor packages receive only this interface. */
export function useReferenceClient(): ReferenceClient {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const router = useRouter();
  return useMemo<ReferenceClient>(() => {
    /** Find out which note or website an address is. */
    const lookUp = async (url: string) => {
      const result = await queryClient.fetchQuery({
        ...trpc.references.resolveUrls.queryOptions({ urls: [url] }),
        staleTime: 0,
      });
      // The new reference shows its name as soon as it has its target.
      for (const { preview, target } of result.items)
        if (target)
          keepPreview(queryClient, trpc, target, {
            preview,
            readAt: Date.now(),
          });
      return result;
    };
    /**
     * Until an address is looked up, its reference takes it for a website. Both
     * ask the same question, so that they share one request and its answer.
     */
    const loadWhole = async (target: ReferenceTarget) => {
      if (target.kind === "document")
        return queryClient.fetchQuery({
          ...trpc.references.getPreviews.queryOptions({ targets: [target] }),
          staleTime: 0,
        });
      const { items } = await lookUp(target.url);
      return {
        items: items.map((item) => ({
          preview: item.preview,
          target: item.target ?? target,
        })),
      };
    };
    const shownPreview = (target: ReferenceTarget) =>
      queryOptions({
        queryFn: () => loadWhole(target),
        queryKey: shownPreviewKey(trpc, target),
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
          if (href) router.push(noteRoute(href));
          else
            void queryClient
              .fetchQuery(
                trpc.references.getPreviews.queryOptions({ targets: [target] }),
              )
              .then(({ items }) => {
                const preview = items[0]?.preview;
                if (preview?.status === "ready" && preview.href)
                  router.push(noteRoute(preview.href));
              })
              .catch(() => {});
        }
      },
      readPreview,
      resolveUrl: lookUp,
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
          keepPreview(queryClient, trpc, target, known);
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
