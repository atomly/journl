"use client";

import type { Page } from "@acme/db/schema";
import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@acme/ui/dialog";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, Trash2 } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { useCallback, useMemo, useState, useTransition } from "react";
import { removeNode, removePageFromNestedPages } from "~/trpc/cache/tree-cache";
import { useTRPC } from "~/trpc/react";
import {
  useWorkspacePathname,
  useWorkspaceRouter,
} from "~/workspaces/navigation";

type DeletePageDialogProps = {
  page: Page;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  finalFocus?: ComponentProps<typeof DialogContent>["finalFocus"];
};

type DeletePageDialogTriggerProps = ComponentProps<typeof DialogTrigger>;

type DeletePageButtonProps = ComponentProps<typeof Button>;

export function DeletePageButton({
  className,
  children,
  size = "sm",
  variant = "ghost",
  onClick,
  ...props
}: DeletePageButtonProps) {
  return (
    <Button
      aria-label="Delete page"
      variant={variant}
      size={size}
      className={className}
      onClick={(event) => {
        event.stopPropagation();
        onClick?.(event);
      }}
      {...props}
    >
      {children ?? <Trash2 />}
    </Button>
  );
}

export function DeletePageDialogTrigger(props: DeletePageDialogTriggerProps) {
  return <DialogTrigger {...props} />;
}

export function DeletePageDialog({
  page,
  children,
  open,
  onOpenChange,
  finalFocus,
}: DeletePageDialogProps) {
  const pathname = useWorkspacePathname();
  const router = useWorkspaceRouter();
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const [isPending, startTransition] = useTransition();
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const treeQueryFilter = trpc.tree.getChildrenPaginated.infiniteQueryFilter();
  const nestedFolderPagesQueryFilter =
    trpc.tree.getNestedPagesPaginated.infiniteQueryFilter();
  const pageQueryKey = trpc.pages.getById.queryKey({ id: page.id });

  const { mutate: deletePage, isPending: isDeleting } = useMutation(
    trpc.document.delete.mutationOptions({
      onError: (error) => {
        console.error("Failed to delete page:", error);
      },
      onMutate: async () => {
        await Promise.all([
          queryClient.cancelQueries(treeQueryFilter),
          queryClient.cancelQueries(nestedFolderPagesQueryFilter),
          queryClient.cancelQueries({ queryKey: pageQueryKey }),
        ]);

        if (page.node_id) {
          removeNode({
            nodeId: page.node_id,
            queryClient,
            queryFilter: treeQueryFilter,
          });
        }

        removePageFromNestedPages({
          pageId: page.id,
          queryClient,
          queryFilter: nestedFolderPagesQueryFilter,
        });

        queryClient.removeQueries({ exact: true, queryKey: pageQueryKey });
      },
      onSettled: () =>
        Promise.all([
          queryClient.invalidateQueries({ queryKey: trpc.tree.pathKey() }),
          queryClient.invalidateQueries({ queryKey: trpc.folders.pathKey() }),
          queryClient.invalidateQueries({
            queryKey: trpc.pages.getById.pathKey(),
          }),
        ]),
      onSuccess: () => {
        for (const queryKey of [
          trpc.references.getPreviews.queryKey(),
          trpc.references.getEmbedContent.queryKey(),
          trpc.references.listBacklinks.queryKey(),
          trpc.references.listOccurrences.queryKey(),
          trpc.references.queryNeighbors.queryKey(),
          trpc.references.getGraph.infiniteQueryKey(),
        ]) {
          void queryClient.invalidateQueries({ queryKey });
        }

        if (pathname === `/pages/${page.id}`) {
          router.push("/journal");
        }

        setDialogOpen(false);
      },
    }),
  );

  const isControlled = open !== undefined;
  const isDialogOpen = isControlled ? open : uncontrolledOpen;

  const setDialogOpen = useCallback(
    (nextOpen: boolean) => {
      if (!isControlled) {
        setUncontrolledOpen(nextOpen);
      }

      onOpenChange?.(nextOpen);
    },
    [isControlled, onOpenChange],
  );

  const showLoading = useMemo(
    () => isPending || isDeleting,
    [isDeleting, isPending],
  );

  const confirmDelete = useCallback(() => {
    startTransition(() => {
      deletePage({ id: page.document_id });
    });
  }, [deletePage, page.document_id]);

  return (
    <Dialog open={isDialogOpen} onOpenChange={setDialogOpen}>
      {children}

      <DialogContent finalFocus={finalFocus}>
        <DialogHeader>
          <DialogTitle>Delete Page</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete{" "}
            {page.title ? `"${page.title}"` : "this page"}? This action cannot
            be undone.
          </DialogDescription>
        </DialogHeader>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => {
              setDialogOpen(false);
            }}
            disabled={showLoading}
          >
            Cancel
          </Button>
          <Button
            autoFocus
            tabIndex={0}
            variant="destructive"
            onClick={confirmDelete}
            disabled={showLoading}
          >
            {showLoading ? (
              <>
                <Loader2 className="animate-spin" />
                Deleting...
              </>
            ) : (
              "Delete"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
