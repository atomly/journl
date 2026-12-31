"use client";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@acme/ui/dialog";
import { Field, FieldLabel } from "@acme/ui/field";
import { Input } from "@acme/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type RefObject, useId, useState } from "react";
import { folderDestinationLabels } from "~/lib/tree-model";
import { useTRPC } from "~/trpc/react";
import { useTopLevelName } from "~/workspaces/use-workspaces";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import type { JournalEntryActionsProps } from "./journal-entry-actions";

/** Asks for a name and a place, and makes a page of an entry. */
export function JournalEntryConvertToPage({
  button,
  date,
  documentId,
  onOpenChange,
  open,
  saveNow,
  title,
}: JournalEntryActionsProps & {
  /** Gets the focus back. */
  button: RefObject<HTMLButtonElement | null>;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const workspaceId = useWorkspaceId();
  const [name, setName] = useState(title);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [parentNodeId, setParentNodeId] = useState<string | null>(null);

  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const folders = useQuery({
    ...trpc.folders.getByUser.queryOptions(),
    enabled: open,
  });
  const labels = folderDestinationLabels(folders.data ?? []);
  const topLevel = useTopLevelName();
  const destinations: { label: string; value: string | null }[] = [
    { label: topLevel, value: null },
    ...(folders.data ?? [])
      .filter((folder) => folder.node_id && folder.edge_id)
      .map((folder) => ({
        label: labels.get(folder.node_id ?? "") ?? folder.name,
        value: folder.node_id,
      })),
  ];
  const titleId = useId();
  const destinationId = useId();
  const router = useRouter();
  const convert = useMutation(trpc.journal.convertToPage.mutationOptions());
  const close = () => {
    if (busy) return;
    setError("");
    onOpenChange(false);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent finalFocus={button}>
        <DialogHeader>
          <DialogTitle>Convert entry to a page</DialogTitle>
          <DialogDescription>
            The entry becomes a page. The journal keeps a reference to it.
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError("");
            try {
              await saveNow?.();
              const result = await convert.mutateAsync({
                date,
                documentId,
                parentNodeId,
                title: name,
              });
              await Promise.all(
                [
                  trpc.journal.getFeed.infiniteQueryKey(),
                  trpc.tree.getChildrenPaginated.infiniteQueryKey(),
                  trpc.folders.getByUser.queryKey(),
                  trpc.references.getPreviews.queryKey(),
                  trpc.references.getEmbedContent.queryKey(),
                  trpc.references.listBacklinks.queryKey(),
                  trpc.references.getGraph.infiniteQueryKey(),
                ].map((queryKey) =>
                  queryClient.invalidateQueries({ queryKey }),
                ),
              );
              router.push(`/w/${workspaceId}/pages/${result.page.id}`);
              router.refresh();
            } catch (error) {
              setError(
                error instanceof Error
                  ? error.message
                  : "Unable to convert this entry. Your writing has been kept.",
              );
              setBusy(false);
            }
          }}
        >
          <Field>
            <FieldLabel htmlFor={titleId}>Page title</FieldLabel>
            <Input
              id={titleId}
              autoFocus
              required
              maxLength={255}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={busy}
            />
          </Field>
          <Field>
            <FieldLabel htmlFor={destinationId}>Destination</FieldLabel>
            <Select
              items={destinations}
              value={parentNodeId}
              onValueChange={setParentNodeId}
              disabled={busy || folders.isPending}
            >
              <SelectTrigger
                id={destinationId}
                // Base UI reads null as nothing chosen. Here it is the top level.
                className="w-full data-placeholder:text-foreground"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {destinations.map(({ label, value }) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={close}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? "Converting…" : "Convert to page"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
