"use client";
import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@acme/ui/sheet";
import { Skeleton } from "@acme/ui/skeleton";
import { useIsMobile } from "@acme/ui/use-mobile";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Pencil, X } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  type ExploreEdge,
  type ExploreNode,
  getExploreTitle,
} from "~/references/explore-graph";
import { exploreUpdatedLabel } from "~/references/explore-note-list";
import { noteRoute } from "~/references/note-route";
import { useTRPC } from "~/trpc/react";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { ExploreCanvas } from "../../graph/_components/explore-canvas";
import type { ExploreCamera } from "../../graph/_components/explore-flow";
import { ExplorePreview } from "../../graph/_components/explore-preview";
import { RelatedThreads, ThreadItems } from "./cluster-items";
import { ExploreError, PageButtons } from "./explore-overview";
import { useExploreState } from "./explore-state";

type ClusterViewState = {
  camera: ExploreCamera;
  edge: string | undefined;
  scroll: number;
  selected: string | undefined;
};
type SuccessorViewState = {
  cursor: string | undefined;
  history: (string | undefined)[];
};

export function ClusterExplorer({ clusterId }: { clusterId: string }) {
  const workspaceId = useWorkspaceId();
  const trpc = useTRPC();
  const router = useRouter();
  const cache = useQueryClient();
  const mobile = useIsMobile();
  const [view, setView] = useExploreState<ClusterViewState>(
    `cluster:${clusterId}:flow-v1`,
    {
      camera: undefined,
      edge: undefined,
      scroll: 0,
      selected: undefined,
    },
  );
  const [successorView, setSuccessorView] = useExploreState<SuccessorViewState>(
    `successors:${clusterId}`,
    {
      cursor: undefined,
      history: [],
    },
  );
  const summary = useQuery(
    trpc.explore.getCluster.queryOptions(
      { clusterId, cursor: successorView.cursor },
      { refetchInterval: (q) => (q.state.data?.refreshing ? 3000 : false) },
    ),
  );
  useEffect(() => {
    if (summary.data?.restartRequired)
      setSuccessorView({ cursor: undefined, history: [] });
  }, [summary.data?.restartRequired, setSuccessorView]);
  const map = useQuery(
    trpc.explore.getClusterMap.queryOptions(
      { clusterId },
      { enabled: !!summary.data?.summary },
    ),
  );
  const [renameOpen, setRenameOpen] = useState(false);
  const [name, setName] = useState("");
  const rename = useMutation(
    trpc.explore.renameCluster.mutationOptions({
      onSuccess: async () => {
        setRenameOpen(false);
        await cache.invalidateQueries({ queryKey: trpc.explore.pathKey() });
      },
    }),
  );
  const viewport = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(780);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the viewport mounts after map loading, so attach the observer when its snapshot arrives.
  useEffect(() => {
    const element = viewport.current;
    if (!element) return;
    const measure = () => setWidth(Math.max(280, element.clientWidth));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [map.data?.snapshotId]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: restore after the loading shell is replaced and when the saved scroll changes.
  useEffect(() => {
    if (viewport.current) viewport.current.scrollTop = view.scroll;
  }, [map.data?.snapshotId, view.scroll]);
  useEffect(() => {
    if (summary.data?.snapshotId)
      void cache.invalidateQueries({
        queryKey: trpc.explore.getClusterMap.queryKey({ clusterId }),
      });
  }, [summary.data?.snapshotId, cache, clusterId, trpc]);
  const graph = map.data?.graph ?? { edges: [], nodes: [] };
  const selected = graph.nodes.find((n) => n.key === view.selected);
  function select(node: ExploreNode, edge?: ExploreEdge) {
    setView((v) => ({
      ...v,
      edge: edge ? `${edge.fromKey}|${edge.toKey}` : undefined,
      selected: node.key,
    }));
  }
  function explore(node: ExploreNode) {
    if (node.target?.kind === "document")
      router.push(
        `/explore/notes/${node.target.documentId}?thread=${clusterId}`,
      );
  }
  const preview = selected ? (
    <ExplorePreview
      node={selected}
      graph={graph}
      selectedEdge={view.edge}
      onSelect={select}
      onExplore={explore}
      onOpen={(n) => {
        if (n.href) router.push(noteRoute(n.href));
      }}
    />
  ) : null;
  const thread = summary.data?.summary;
  return (
    <main
      data-workspace-section
      className="flex min-h-full flex-col gap-5 py-6"
    >
      <nav
        aria-label="Exploration trail"
        className="flex items-center gap-2 text-sm"
      >
        <Link
          href={`/w/${workspaceId}/explore`}
          className="inline-flex min-h-11 items-center gap-2 text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" />
          Explore
        </Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page" className="truncate">
          {thread?.name ?? "Thread"}
        </span>
      </nav>
      {summary.isPending ? (
        <Skeleton className="h-96 rounded-2xl" />
      ) : summary.isError ? (
        <ExploreError
          retry={() => {
            if (successorView.cursor)
              setSuccessorView({ cursor: undefined, history: [] });
            else void summary.refetch();
          }}
        />
      ) : !thread ? (
        <section className="rounded-2xl border p-6">
          <h1 className="font-semibold text-xl">This thread has changed</h1>
          <p className="mt-2 text-muted-foreground text-sm">
            Its notes may now belong to other threads. Your notes remain
            available in Explore.
          </p>
          <p className="mt-2 text-muted-foreground text-sm">
            {summary.data.successorTotal} current threads
          </p>
          <div className="mt-4 flex flex-col gap-2">
            {summary.data.successors.map((s) => (
              <Link
                key={s.id}
                href={`/w/${workspaceId}/explore/clusters/${s.id}`}
                className="min-h-11 rounded-lg border p-3"
              >
                {s.name} →
              </Link>
            ))}
            <Link
              href={`/w/${workspaceId}/explore`}
              className="min-h-11 py-3 text-link"
            >
              Browse your threads →
            </Link>
          </div>
          <PageButtons
            history={successorView.history}
            nextCursor={summary.data.nextSuccessorCursor}
            busy={summary.isFetching}
            onPrevious={() =>
              setSuccessorView((v) => ({
                cursor: v.history.at(-1),
                history: v.history.slice(0, -1),
              }))
            }
            onNext={() =>
              setSuccessorView((v) => ({
                cursor: summary.data.nextSuccessorCursor,
                history: [...v.history, v.cursor],
              }))
            }
          />
        </section>
      ) : (
        <>
          <header className="flex items-start justify-between gap-4">
            <div>
              <h1 className="break-words font-semibold text-2xl">
                {thread.name}
              </h1>
              <p className="mt-2 text-muted-foreground text-sm">
                {thread.primaryCount} notes · {thread.sourceCount}{" "}
                {thread.sourceCount === 1 ? "source" : "sources"}
                {thread.relatedCount > 0
                  ? ` · ${thread.relatedCount} related notes`
                  : ""}
              </p>
              <p className="mt-2 text-muted-foreground text-xs">
                {exploreUpdatedLabel(thread.lastActivity)}
              </p>
              <nav
                className="mt-3 flex flex-wrap gap-2"
                aria-label="Representative notes"
              >
                {thread.representatives.map((note) => (
                  <Link
                    key={note.id}
                    href={`/w/${workspaceId}/explore/notes/${note.id}?thread=${clusterId}`}
                    className="inline-flex min-h-11 items-center rounded-lg border px-3 text-sm hover:bg-accent"
                  >
                    {getExploreTitle(note)}
                  </Link>
                ))}
              </nav>
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              className="pointer-coarse:size-11"
              aria-label="Rename thread"
              onClick={() => {
                setName(thread.name);
                setRenameOpen(true);
              }}
            >
              <Pencil />
            </Button>
          </header>
          <div className="grid min-w-0 gap-5 md:grid-cols-[minmax(0,1fr)_20rem]">
            <div className="min-w-0 space-y-5">
              <section
                className="overflow-hidden rounded-2xl border"
                aria-label="Thread map"
              >
                <div className="flex min-h-14 items-center justify-between gap-3 border-b px-4">
                  <p className="text-muted-foreground text-xs">
                    Select a note or source to reveal its connections
                  </p>
                </div>
                <div
                  ref={viewport}
                  onScroll={(e) => {
                    const scroll = e.currentTarget.scrollTop;
                    setView((v) => ({ ...v, scroll }));
                  }}
                  className="h-[min(65dvh,40rem)] min-h-80 overflow-auto bg-card/20"
                >
                  {map.isPending ? (
                    <Skeleton className="m-4 h-80 rounded-xl" />
                  ) : map.isError ? (
                    <ExploreError retry={() => void map.refetch()} />
                  ) : (
                    <ExploreCanvas
                      cluster
                      graph={graph}
                      width={width}
                      selectedKey={selected?.key}
                      selectedEdgeKey={view.edge}
                      camera={view.camera}
                      onCamera={(camera) => setView((v) => ({ ...v, camera }))}
                      onSelect={select}
                      onDeselect={() =>
                        setView((v) => ({
                          ...v,
                          edge: undefined,
                          selected: undefined,
                        }))
                      }
                    />
                  )}
                </div>
                <div className="border-t px-4 py-3 text-muted-foreground text-xs">
                  {map.data &&
                  (map.data.omittedNotes > 0 ||
                    map.data.omittedSources > 0 ||
                    map.data.hasMoreConnections)
                    ? `${map.data.omittedNotes} ${map.data.omittedNotes === 1 ? "note" : "notes"} and ${map.data.omittedSources} ${map.data.omittedSources === 1 ? "source" : "sources"} outside this map.${map.data.hasMoreConnections ? " More connections are available." : ""} Browse every note and source below.`
                    : "Lines show references written in your notes."}
                  {summary.data.refreshing && (
                    <span role="status"> Updating this thread…</span>
                  )}
                </div>
              </section>
              <RelatedThreads
                clusterId={clusterId}
                snapshotId={summary.data.snapshotId}
              />
              <ThreadItems
                clusterId={clusterId}
                snapshotId={summary.data.snapshotId}
              />
            </div>
            <aside className="hidden min-w-0 md:sticky md:top-24 md:block md:max-h-[calc(100dvh-7rem)] md:self-start md:overflow-auto md:rounded-2xl md:border">
              {preview ?? (
                <div className="p-5">
                  <h2 className="font-medium text-sm">Read the context</h2>
                  <p className="mt-2 text-muted-foreground text-sm leading-relaxed">
                    Select a note or source to read the passages behind its
                    connections. Open a note to continue writing, or explore it
                    to follow another thread.
                  </p>
                </div>
              )}
            </aside>
          </div>
        </>
      )}
      <Sheet
        open={mobile && !!selected}
        onOpenChange={(open) => {
          if (!open) setView((v) => ({ ...v, selected: undefined }));
        }}
      >
        <SheetContent
          side="bottom"
          showCloseButton={false}
          className="h-[78dvh] max-h-[78dvh] overflow-hidden rounded-t-2xl p-0"
        >
          <SheetTitle className="sr-only">Selected note or source</SheetTitle>
          <SheetDescription className="sr-only">
            Read its references and supporting passages.
          </SheetDescription>
          <div className="h-full overflow-auto overscroll-contain pb-[env(safe-area-inset-bottom)]">
            <Button
              variant="ghost"
              size="icon-sm"
              className="absolute top-3 right-3 pointer-coarse:size-11"
              aria-label="Close preview"
              onClick={() => setView((v) => ({ ...v, selected: undefined }))}
            >
              <X />
            </Button>
            {preview}
          </div>
        </SheetContent>
      </Sheet>
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent>
          <DialogTitle>Rename thread</DialogTitle>
          <DialogDescription>
            Your name stays when the thread updates.
          </DialogDescription>
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              rename.mutate({ clusterId, name });
            }}
          >
            <Input
              aria-label="Thread name"
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
              autoFocus
            />
            {rename.isError && (
              <p role="alert" className="text-destructive text-sm">
                Could not rename this thread. Try again.
              </p>
            )}
            <Button type="submit" disabled={!name.trim() || rename.isPending}>
              Save name
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </main>
  );
}
