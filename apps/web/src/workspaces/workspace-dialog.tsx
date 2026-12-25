"use client";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@acme/ui/dialog";
import { Input } from "@acme/ui/input";
import { useId, useRef, useState } from "react";
import {
  unusedWorkspaceIcon,
  workspaceEmoji,
  workspaceEmojiChoices,
  workspaceIcon,
  workspaceIcons,
  workspaceIdentity,
} from "./identity";
import { WorkspaceIcon } from "./workspace-icon";

type Identity = { name: string; icon: string };
type Item = Identity & { id: string };
type Contents = {
  data?: { pages: number; folders: number; entries: number };
  isError: boolean;
  refetch: () => void;
};

export type WorkspaceDialogView =
  | { kind: "create" }
  | { kind: "edit"; item: Item }
  | { kind: "delete"; item: Item };

type WorkspaceDialogProps = {
  /** What the dialog shows, or `null` while it is closed. */
  view: WorkspaceDialogView | null;
  onViewChange: (view: WorkspaceDialogView | null) => void;
  items: Item[];
  /** What the workspace that is about to be deleted contains. */
  contents: Contents;
  onSave: (identity: Identity, id?: string) => Promise<void>;
  onRemove: (item: Item) => Promise<void>;
};

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

function EditWorkspace({
  item,
  items,
  pending,
  onSave,
  onDelete,
  onCancel,
}: {
  item?: Item;
  items: Item[];
  pending: boolean;
  onSave: (value: Identity) => void;
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [icon, setIcon] = useState(
    () => item?.icon ?? unusedWorkspaceIcon(items.map((other) => other.icon)),
  );
  const [emoji, setEmoji] = useState(!workspaceIcon.safeParse(icon).success);
  const [typed, setTyped] = useState("");
  const typedId = useId();
  const identity = workspaceIdentity.safeParse({ icon, name });
  const invalidEmoji = !!typed && !workspaceEmoji.safeParse(typed).success;
  return (
    <form
      className="grid grid-cols-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (identity.success && !invalidEmoji) onSave(identity.data);
      }}
    >
      <DialogTitle className="mb-4 font-semibold text-base">
        {item ? "Edit workspace" : "New workspace"}
      </DialogTitle>
      <div className="flex items-center gap-2.5">
        <span className="journl-workspace-preview">
          <WorkspaceIcon icon={icon} className="size-[18px]" />
        </span>
        <Input
          autoFocus
          aria-label="Name"
          autoComplete="off"
          className="h-10 rounded-[11px]"
          maxLength={40}
          placeholder="Name"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <fieldset className="journl-workspace-choices">
        <legend className="sr-only">Icon</legend>
        <div className="mt-4 mb-2 flex gap-0.5">
          {[false, true].map((choice) => (
            <Button
              key={String(choice)}
              size="sm"
              variant="ghost"
              aria-pressed={emoji === choice}
              className="pointer-coarse:h-11 text-muted-foreground aria-pressed:bg-muted aria-pressed:text-foreground"
              onClick={() => {
                setEmoji(choice);
                setTyped("");
              }}
            >
              {choice ? "Emoji" : "Icons"}
            </Button>
          ))}
        </div>
        <div className="grid grid-cols-6 gap-1">
          {(emoji ? workspaceEmojiChoices : workspaceIcons).map((choice) => (
            <Button
              key={choice}
              variant={icon === choice ? "selected" : "ghost"}
              aria-pressed={icon === choice}
              aria-label={choice}
              className="h-10 pointer-coarse:h-11 rounded-[9px] px-0 text-muted-foreground aria-pressed:text-accent-foreground"
              onClick={() => {
                setIcon(choice);
                setTyped("");
              }}
            >
              <WorkspaceIcon icon={choice} className="size-[18px]" />
            </Button>
          ))}
        </div>
        {emoji && (
          <div className="mt-2 grid gap-1.5">
            <label className="sr-only" htmlFor={typedId}>
              Another emoji
            </label>
            <Input
              id={typedId}
              autoComplete="off"
              aria-invalid={invalidEmoji}
              className="h-10 rounded-[11px]"
              maxLength={48}
              placeholder="Or type another emoji"
              value={typed}
              onChange={(event) => {
                const value = event.target.value.trim();
                setTyped(value);
                const valid = workspaceEmoji.safeParse(value);
                if (valid.success) setIcon(valid.data);
              }}
            />
            {invalidEmoji && (
              <p className="text-destructive text-xs" role="alert">
                Enter one emoji.
              </p>
            )}
          </div>
        )}
      </fieldset>
      <div className="mt-5 flex items-center justify-end gap-1.5">
        {onDelete && (
          <Button
            variant="ghost"
            className="mr-auto -ml-2 h-9 pointer-coarse:h-11 px-2 text-destructive hover:text-destructive"
            disabled={pending}
            onClick={onDelete}
          >
            Delete…
          </Button>
        )}
        <Button
          variant="ghost"
          className="h-9 pointer-coarse:h-11"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          className="h-9 pointer-coarse:h-11"
          disabled={!identity.success || invalidEmoji || pending}
        >
          {item ? "Save" : "Create"}
        </Button>
      </div>
    </form>
  );
}

function DeleteWorkspace({
  item,
  contents: { data, isError, refetch },
  pending,
  onDelete,
  onCancel,
}: {
  item: Item;
  contents: Contents;
  pending: boolean;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [typed, setTyped] = useState("");
  return (
    <form
      className="grid grid-cols-1"
      onSubmit={(event) => {
        event.preventDefault();
        if (data && typed === item.name) onDelete();
      }}
    >
      <DialogTitle className="wrap-anywhere mb-3 pr-6 font-semibold text-base leading-snug">
        Delete {item.name}?
      </DialogTitle>
      <DialogDescription className="mb-3.5">
        {isError
          ? "Couldn’t check what this workspace contains."
          : data
            ? `This permanently deletes ${plural(data.pages, "page", "pages")}, ${plural(data.folders, "folder", "folders")} and ${plural(data.entries, "journal entry", "journal entries")}. You can’t undo it.`
            : "Checking what this workspace contains…"}
      </DialogDescription>
      {isError ? (
        <Button
          variant="outline"
          className="h-10 justify-self-start"
          onClick={refetch}
        >
          Try again
        </Button>
      ) : (
        <Input
          autoFocus
          aria-label={`Type ${item.name} to confirm`}
          autoComplete="off"
          className="h-10 rounded-[11px]"
          placeholder={`Type “${item.name}” to confirm`}
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
        />
      )}
      <div className="mt-5 flex justify-end gap-1.5">
        <Button
          variant="ghost"
          className="h-9 pointer-coarse:h-11"
          disabled={pending}
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          type="submit"
          variant="destructive"
          className="h-9 pointer-coarse:h-11"
          disabled={!data || typed !== item.name || pending}
        >
          Delete workspace
        </Button>
      </div>
    </form>
  );
}

/** Creates, edits and deletes a workspace. */
export function WorkspaceDialog({
  view,
  onViewChange,
  items,
  contents,
  onSave,
  onRemove,
}: WorkspaceDialogProps) {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  // Keep the content while the dialog fades out, or it would close empty.
  const last = useRef({ contents, view });
  if (view) last.current = { contents, view };
  const { contents: shownContents, view: shown } = last.current;
  const busy = pending || !view;
  const show = (next: WorkspaceDialogView | null) => {
    setFailed(false);
    onViewChange(next);
  };
  const perform = async (task: Promise<void>) => {
    setPending(true);
    setFailed(false);
    try {
      await task;
      show(null);
    } catch {
      setFailed(true);
    } finally {
      setPending(false);
    }
  };
  return (
    <Dialog
      open={!!view}
      onOpenChange={(open) => {
        if (!open && !pending) show(null);
      }}
    >
      <DialogContent
        className="max-h-[calc(100dvh-1.5rem)] max-w-[340px] grid-cols-1 overflow-y-auto rounded-xl p-5 sm:max-w-[340px]"
        showCloseButton={false}
      >
        {shown?.kind === "delete" ? (
          <DeleteWorkspace
            item={shown.item}
            contents={shownContents}
            pending={busy}
            onCancel={() => show(null)}
            onDelete={() => void perform(onRemove(shown.item))}
          />
        ) : (
          shown && (
            <EditWorkspace
              item={shown.kind === "edit" ? shown.item : undefined}
              items={items}
              pending={busy}
              onCancel={() => show(null)}
              onDelete={
                shown.kind === "edit" && items.length > 1
                  ? () => show({ item: shown.item, kind: "delete" })
                  : undefined
              }
              onSave={(value) =>
                void perform(
                  onSave(
                    value,
                    shown.kind === "edit" ? shown.item.id : undefined,
                  ),
                )
              }
            />
          )
        )}
        {failed && (
          <p role="alert" className="text-destructive text-sm">
            Couldn’t save this change. Check your connection and try again.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
