"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useAccountTRPC } from "~/trpc/react";
import { unusedWorkspaceIcon } from "./identity";
import { useWorkspaces } from "./use-workspaces";
import { notifyWorkspaceChanges } from "./workspace-changes";
import {
  DeleteWorkspaceForm,
  WorkspaceDialog,
  WorkspaceForm,
} from "./workspace-dialog";

type Workspace = { id: string; name: string; icon: string };

export type WorkspaceEditorView =
  | { kind: "create" }
  | { kind: "edit"; item: Workspace }
  | { kind: "delete"; item: Workspace };

type DeleteFormProps = Omit<
  React.ComponentProps<typeof DeleteWorkspaceForm>,
  "contents" | "name" | "onRetry"
> & { item: Workspace };

function DeleteWorkspace({ item, ...props }: DeleteFormProps) {
  const counts = useQuery(
    useAccountTRPC().workspace.counts.queryOptions(
      { id: item.id },
      // Always count again: this is what the user agrees to delete.
      { gcTime: 0, staleTime: 0 },
    ),
  );
  return (
    <DeleteWorkspaceForm
      {...props}
      name={item.name}
      contents={counts.isError ? null : counts.data}
      onRetry={() => void counts.refetch()}
    />
  );
}

/** Creates, edits and deletes the account's workspaces in a dialog. */
export function WorkspaceEditor({
  open,
  onOpenChange,
  view,
  onViewChange,
  onCreated,
  onRemoved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Kept after closing, so the dialog doesn't turn empty while it fades. */
  view: WorkspaceEditorView;
  onViewChange: (view: WorkspaceEditorView) => void;
  onCreated: (id: string) => void;
  /** The server also says which workspace to continue in. */
  onRemoved: (id: string, continueIn: string) => void;
}) {
  const trpc = useAccountTRPC();
  const client = useQueryClient();
  const { list } = useWorkspaces();
  const refresh = () =>
    client.invalidateQueries({ queryKey: trpc.workspace.list.queryKey() });

  const create = useMutation(
    trpc.workspace.create.mutationOptions({
      onSuccess: async ({ id }) => {
        notifyWorkspaceChanges("list");
        await refresh();
        onOpenChange(false);
        onCreated(id);
      },
    }),
  );
  const update = useMutation(
    trpc.workspace.update.mutationOptions({
      onSuccess: async () => {
        notifyWorkspaceChanges("list");
        await refresh();
        onOpenChange(false);
      },
    }),
  );
  const remove = useMutation(
    trpc.workspace.remove.mutationOptions({
      onSuccess: async ({ workspaceId }, { id }) => {
        notifyWorkspaceChanges("content");
        // Leave first: the open route belongs to what was just deleted.
        onRemoved(id, workspaceId);
        await refresh();
        onOpenChange(false);
      },
    }),
  );
  const saving = create.isPending || update.isPending || remove.isPending;
  // The buttons can still be pressed while the dialog fades out.
  const pending = saving || !open;
  const close = () => {
    create.reset();
    update.reset();
    remove.reset();
    onOpenChange(false);
  };
  const form = () => {
    switch (view.kind) {
      case "create":
        return (
          <WorkspaceForm
            title="New workspace"
            submitLabel="Create"
            defaultValue={{
              icon: unusedWorkspaceIcon(list.map(({ icon }) => icon)),
              name: "",
            }}
            failed={create.isError}
            pending={pending}
            onCancel={close}
            onSubmit={(identity) => create.mutate(identity)}
          />
        );
      case "edit": {
        const { item } = view;
        return (
          <WorkspaceForm
            key={item.id}
            title="Edit workspace"
            submitLabel="Save"
            defaultValue={item}
            failed={update.isError}
            pending={pending}
            onCancel={close}
            onDelete={
              list.length > 1
                ? () => onViewChange({ item, kind: "delete" })
                : undefined
            }
            onSubmit={(identity) => update.mutate({ ...identity, id: item.id })}
          />
        );
      }
      case "delete": {
        const { id, name } = view.item;
        return (
          <DeleteWorkspace
            key={id}
            item={view.item}
            failed={remove.isError}
            pending={pending}
            onCancel={close}
            onSubmit={() => remove.mutate({ id, name })}
          />
        );
      }
    }
  };
  return (
    <WorkspaceDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !saving) close();
      }}
    >
      {form()}
    </WorkspaceDialog>
  );
}
