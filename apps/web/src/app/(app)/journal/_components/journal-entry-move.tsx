"use client";

import { Button } from "@acme/ui/button";
import { toast } from "@acme/ui/toast";
import { Tooltip, TooltipContent, TooltipTrigger } from "@acme/ui/tooltip";
import { useQuery } from "@tanstack/react-query";
import { FolderInput } from "lucide-react";
import { useRef, useState } from "react";
import { type MoveChoice, MovePicker } from "~/components/move-picker";
import { useTRPC, useWorkspaceClient } from "~/trpc/react";
import { useWorkspaceMoved } from "~/workspaces/use-move-to-workspace";
import { useWorkspaces } from "~/workspaces/use-workspaces";

/** Moves an entry to the same day elsewhere. Hidden with one workspace. */
export function JournalEntryMove({
  date,
  title,
  documentId,
  saveNow,
}: {
  date: string;
  title: string;
  documentId: string;
  /** Saves pending edits first, so all of the writing moves together. */
  saveNow?: () => Promise<void>;
}) {
  const trpc = useTRPC();
  const clientFor = useWorkspaceClient();
  const announce = useWorkspaceMoved();
  const { active, list } = useWorkspaces();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const taken = useQuery({
    ...trpc.journal.getWorkspacesByDate.queryOptions({ date }),
    enabled: open,
    staleTime: 0,
  });
  if (!active || list.length < 2) return null;
  const from = active.id;

  async function move({ workspace: to }: MoveChoice) {
    setOpen(false);
    setBusy(true);
    const entry = { date, documentId };
    try {
      await saveNow?.();
      await clientFor(from).journal.move.mutate({
        ...entry,
        workspaceId: to.id,
      });
      announce({
        from,
        paths: [`/journal/${date}`],
        to,
        undo: () =>
          clientFor(to.id).journal.move.mutate({ ...entry, workspaceId: from }),
      });
    } catch (error) {
      toast.add({
        description:
          error instanceof Error
            ? error.message
            : "Couldn’t move this. Please try again.",
        priority: "high",
        type: "error",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              ref={button}
              variant="ghost"
              size="icon"
              className="pointer-coarse:size-11 size-10 text-muted-foreground"
              aria-expanded={open}
              aria-haspopup="dialog"
              aria-label="Move entry to workspace"
              disabled={busy}
              onClick={() => setOpen(!open)}
            >
              <FolderInput />
            </Button>
          }
        />
        <TooltipContent>Move to workspace</TooltipContent>
      </Tooltip>
      <MovePicker
        anchor={button.current}
        finalFocus={button}
        groups={[active, ...list.filter(({ id }) => id !== from)].map(
          (workspace) =>
            workspace.id === from
              ? { here: null, workspace }
              : {
                  // Each workspace has one entry per day.
                  unavailable: taken.data?.includes(workspace.id)
                    ? "Already has an entry"
                    : undefined,
                  workspace,
                },
        )}
        label={title}
        onChoose={move}
        onOpenChange={setOpen}
        open={open}
        side="bottom"
      />
    </>
  );
}
