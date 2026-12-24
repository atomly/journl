"use client";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { toast } from "@acme/ui/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FolderInput } from "lucide-react";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { useTRPC } from "~/trpc/react";
import { withinWorkspace, workspacePath } from "./paths";
import { useWorkspaces } from "./use-workspaces";
import { notifyWorkspaceChanges } from "./workspace-changes";
import { WorkspaceIcon } from "./workspace-icon";

/** Choose another workspace for something, then say where it went. */
export function MoveToWorkspaceDialog({
  open,
  onOpenChange,
  description,
  unavailable,
  onMove,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  description: ReactNode;
  /** Workspaces that cannot take it, and why. */
  unavailable?: { ids: readonly string[]; reason: string };
  /** Returns the paths of everything that moved, starting with the item itself. */
  onMove: (workspaceId: string) => Promise<readonly string[]>;
}) {
  const client = useQueryClient();
  const router = useRouter();
  const { active, list } = useWorkspaces();
  const [selected, setSelected] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const target = list.find((item) => item.id === selected);

  async function move({ id, name }: { id: string; name: string }) {
    setBusy(true);
    setError("");
    try {
      const paths = await onMove(id);
      notifyWorkspaceChanges("content");
      onOpenChange(false);
      setSelected("");
      const current = withinWorkspace(window.location.pathname);
      // Stay here, unless the page on screen is what moved.
      const follow = paths.includes(current);
      const [first] = paths;
      // Both workspaces changed, and each has its own cached data. A screen
      // that is closing can't load what it showed any more.
      void client.invalidateQueries({
        refetchType: follow ? "none" : "active",
      });
      if (follow) router.push(workspacePath(current, id));
      toast.add({
        actionProps:
          follow || !first
            ? undefined
            : {
                children: "Open",
                onClick: () => router.push(workspacePath(first, id)),
              },
        title: `Moved to ${name}`,
        type: "success",
      });
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Couldn’t move this. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
        setSelected("");
        setError("");
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Move to workspace</DialogTitle>
          <DialogDescription className="wrap-anywhere">
            {description}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[40dvh] space-y-1 overflow-y-auto">
          {list
            .filter((item) => item.id !== active?.id)
            .map((item) => {
              const taken = unavailable?.ids.includes(item.id);
              return (
                <Button
                  key={item.id}
                  className="pointer-coarse:h-11 w-full justify-start"
                  variant={item.id === selected ? "selected" : "ghost"}
                  aria-pressed={item.id === selected}
                  disabled={busy || taken}
                  onClick={() => setSelected(item.id)}
                >
                  <WorkspaceIcon icon={item.icon} />
                  <span className="truncate">{item.name}</span>
                  {taken && (
                    <span className="ml-auto shrink-0 font-normal text-xs">
                      {unavailable?.reason}
                    </span>
                  )}
                </Button>
              );
            })}
        </div>
        {error && (
          <p role="alert" className="text-destructive text-sm">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            className="min-w-0 max-w-full shrink"
            disabled={!target || busy}
            onClick={() => target && void move(target)}
          >
            <span className="truncate">
              {target ? `Move to ${target.name}` : "Move"}
            </span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Moves a page, or a folder with its contents. Hidden with one workspace. */
export function MoveToWorkspace({
  nodeId,
  label,
  onMoved,
  disabled,
}: {
  nodeId: string;
  label: string;
  onMoved: () => void;
  disabled: boolean;
}) {
  const trpc = useTRPC();
  const { active, list } = useWorkspaces();
  const [open, setOpen] = useState(false);
  const move = useMutation(trpc.workspace.move.mutationOptions());
  if (!active || list.length < 2) return null;
  return (
    <>
      <Button variant="ghost" disabled={disabled} onClick={() => setOpen(true)}>
        <FolderInput />
        Move to workspace…
      </Button>
      <MoveToWorkspaceDialog
        open={open}
        onOpenChange={setOpen}
        description={
          <>
            Move <strong>{label}</strong> from {active.name} to the top of
            another workspace. A folder takes everything in it along. Links and
            history are kept.
          </>
        }
        onMove={async (workspaceId) => {
          const { paths } = await move.mutateAsync({ nodeId, workspaceId });
          onMoved();
          return paths;
        }}
      />
    </>
  );
}
