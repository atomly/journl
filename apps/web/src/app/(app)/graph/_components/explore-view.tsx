"use client";

import { Button } from "@acme/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";
import { Skeleton } from "@acme/ui/skeleton";
import { useIsMobile } from "@acme/ui/use-mobile";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ArrowLeft, Compass, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type ExploreEdge,
  type ExploreNode,
  getConnectedNotes,
  mergeGraphPages,
} from "~/references/explore-graph";
import { noteRoute } from "~/references/note-route";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { ExploreColumns } from "../../explore/_components/explore-columns";
import { useExploreState } from "../../explore/_components/explore-state";
import { ExploreCanvas } from "./explore-canvas";
import type { ExploreCamera } from "./explore-flow";
import { ExplorePreview } from "./explore-preview";

export type Snapshot = {
  camera: ExploreCamera;
  selectedKey?: string;
  selectedEdge?: string;
  scrollTop: number;
};
export function ExploreView({
  documentId,
  blockId,
  snapshot,
  onSnapshot,
  onTitle,
  onExplore,
}: {
  documentId: string;
  blockId?: string;
  snapshot?: Snapshot;
  onSnapshot(snapshot: Snapshot): void;
  onTitle(title: string): void;
  onExplore(node: ExploreNode): void;
}) {
  const trpc = useTRPC();
  const router = useRouter();
  const mobile = useIsMobile();
  const focusKey = `document:${documentId}`;
  const [stored, setStored] = useExploreState<Snapshot>(
    `note:${documentId}:${blockId ?? ""}:flow-v1`,
    snapshot ?? { camera: undefined, scrollTop: 0 },
  );
  const selectedKey = stored.selectedKey;
  const selectedEdge = stored.selectedEdge;
  const setSelectedKey = (selectedKey?: string) =>
    setStored((v) => ({ ...v, selectedKey }));
  const setSelectedEdge = (selectedEdge?: string) =>
    setStored((v) => ({ ...v, selectedEdge }));
  const camera = stored.camera;
  const setCamera = useCallback(
    (next: ExploreCamera) =>
      setStored((v) => ({
        ...v,
        camera: next,
      })),
    [setStored],
  );
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(920);
  const graphQuery = useInfiniteQuery(
    trpc.references.getGraph.infiniteQueryOptions(
      {
        limit: 200,
        seedBlockId: blockId,
        seedDocumentId: documentId,
        types: ["page", "journal", "external"],
      },
      { getNextPageParam: (page) => page.nextCursor ?? undefined },
    ),
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = graphQuery;
  const graph = useMemo(
    () => mergeGraphPages(graphQuery.data?.pages ?? []),
    [graphQuery.data],
  );
  const root = graph.nodes.find((node) => node.key === focusKey);
  const selected =
    graph.nodes.find((node) => node.key === selectedKey) ??
    (!mobile ? root : undefined);
  const complete = !graphQuery.isPending;
  const rootTitle = root?.title;
  useEffect(() => {
    if (rootTitle) onTitle(rootTitle);
  }, [rootTitle, onTitle]);
  useEffect(() => {
    if (!complete) return;
    const element = viewport.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(280, element.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [complete]);
  useEffect(() => {
    if (complete && viewport.current)
      viewport.current.scrollTop = stored.scrollTop;
  }, [complete, stored.scrollTop]);
  const saveSnapshot = useCallback(() => {
    if (!complete || !viewport.current) return;
    const scrollTop = viewport.current.scrollTop;
    setStored((v) => (v.scrollTop === scrollTop ? v : { ...v, scrollTop }));
    onSnapshot({
      camera,
      scrollTop: viewport.current.scrollTop,
      selectedEdge,
      selectedKey,
    });
  }, [complete, onSnapshot, camera, selectedKey, selectedEdge, setStored]);
  useEffect(() => {
    onSnapshot(stored);
  }, [onSnapshot, stored]);
  const preview = selected ? (
    <ExplorePreview
      node={selected}
      graph={graph}
      focusKey={focusKey}
      selectedEdge={selectedEdge}
      onSelect={select}
      onExplore={onExplore}
      onOpen={(node) => {
        if (node.href) router.push(noteRoute(node.href));
      }}
    />
  ) : null;
  function select(node: ExploreNode, edge?: ExploreEdge) {
    setSelectedKey(node.key);
    setSelectedEdge(edge ? `${edge.fromKey}|${edge.toKey}` : undefined);
  }
  const connectionCount = getConnectedNotes(graph, focusKey).length;
  return (
    <>
      <NoteMemberships documentId={documentId} />
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="break-words font-semibold text-2xl">
            {root ? `Connections for ${root.title}` : "Explore this note"}
          </h1>
          <p className="mt-1 max-w-xl text-muted-foreground text-sm leading-relaxed">
            Follow the notes and sources that connect to this one. Select an
            item to see why it belongs here.
          </p>
          {root?.href && (
            <Link
              href={noteRoute(root.href)}
              className="mt-2 inline-flex min-h-11 items-center gap-1 rounded-md text-muted-foreground text-sm hover:text-foreground"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" /> Back to note
            </Link>
          )}
        </div>
      </header>
      {graphQuery.isError ? (
        <section role="alert" className="rounded-xl border p-8 text-center">
          <p>Could not load your connections.</p>
          <Button
            variant="outline"
            className="mt-3"
            onClick={() => void graphQuery.refetch()}
          >
            Try again
          </Button>
        </section>
      ) : !complete ? (
        <div aria-busy="true">
          <ExploreColumns
            className="@min-[52rem]:grid-cols-[minmax(0,1fr)_22rem]"
            previewClassName="border-0"
            map={
              <Skeleton className="h-[calc(min(70dvh,42rem)+3.5rem)] min-h-94 rounded-2xl" />
            }
            preview={<Skeleton className="h-80 rounded-2xl" />}
          />
          <p className="sr-only" role="status">
            Finding your connections…
          </p>
        </div>
      ) : (
        <ExploreColumns
          className="@min-[52rem]:grid-cols-[minmax(0,1fr)_22rem]"
          previewLabel="Connection context"
          previewClassName="bg-card/30 @2xl:top-[calc(var(--app-header-offset,0px)+1rem)] @2xl:max-h-[calc(100dvh-var(--app-header-offset,0px)-2rem)]"
          map={
            <div className="space-y-5">
              <section
                className="overflow-hidden rounded-2xl border"
                aria-label="Explore connected notes"
              >
                <div className="flex min-h-14 items-center justify-between gap-3 border-b px-3 py-2">
                  <p className="pl-1 text-muted-foreground text-xs">
                    {`${connectionCount} ${hasNextPage ? "connections shown" : connectionCount === 1 ? "connection" : "connections"}`}{" "}
                    · Select a note or source to read its context
                  </p>
                </div>
                <div
                  ref={viewport}
                  onScroll={saveSnapshot}
                  className="h-[min(70dvh,42rem)] min-h-80 overflow-auto bg-card/30"
                >
                  <ExploreCanvas
                    graph={graph}
                    width={width}
                    focusKey={focusKey}
                    selectedKey={selectedKey}
                    selectedEdgeKey={selectedEdge}
                    camera={camera}
                    onCamera={setCamera}
                    onSelect={select}
                    onDeselect={() => {
                      setSelectedKey(undefined);
                      setSelectedEdge(undefined);
                    }}
                  />
                </div>
              </section>
              {hasNextPage && (
                <Button
                  variant="outline"
                  disabled={isFetchingNextPage}
                  onClick={() => void fetchNextPage()}
                >
                  Load more connections
                </Button>
              )}
            </div>
          }
          preview={
            preview ?? (
              <div className="space-y-3 p-6">
                <Compass
                  className="size-6 text-muted-foreground"
                  aria-hidden="true"
                />
                <h2 className="font-medium">Follow a thread</h2>
                <p className="text-muted-foreground text-sm leading-relaxed">
                  Select a note to read a preview and the passages connecting it
                  to this thread.
                </p>
                {root && (
                  <Button
                    variant="link"
                    className="px-0 text-foreground"
                    onClick={() => select(root)}
                  >
                    Preview the starting note →
                  </Button>
                )}
              </div>
            )
          }
        />
      )}
      <Sheet
        open={mobile && Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) {
            setSelectedKey(undefined);
            setSelectedEdge(undefined);
          }
        }}
      >
        <SheetContent
          side="bottom"
          className="h-[78dvh] max-h-[78dvh] overflow-hidden rounded-t-2xl pb-[env(safe-area-inset-bottom)] data-[side=bottom]:h-[78dvh]"
          showCloseButton={false}
        >
          <SheetTitle className="sr-only">Note preview</SheetTitle>
          <SheetDescription className="sr-only">
            Read the note and the passages connecting it to this thread.
          </SheetDescription>
          <div className="absolute top-3 right-3 z-10">
            <Button
              size="icon-sm"
              className="pointer-coarse:size-11"
              variant="ghost"
              aria-label="Close note preview"
              onClick={() => setSelectedKey(undefined)}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
          <div
            key={selectedKey}
            className="min-h-0 flex-1 overflow-auto overscroll-contain"
          >
            {preview}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function NoteMemberships({ documentId }: { documentId: string }) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const query = useQuery(trpc.explore.memberships.queryOptions({ documentId }));
  if (!query.data?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Threads</span>
      {query.data.map((c) => (
        <Link
          key={c.id}
          href={`/w/${workspaceId}/explore/clusters/${c.id}`}
          className="inline-flex min-h-11 items-center rounded-lg border px-3 hover:bg-accent/30"
        >
          {c.name ?? c.generatedName}
          {c.role === "related" ? " · Related" : ""}
        </Link>
      ))}
    </div>
  );
}
