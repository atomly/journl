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
import { Field, FieldError, FieldGroup, FieldLabel } from "@acme/ui/field";
import { Input } from "@acme/ui/input";
import { type ComponentProps, type ReactNode, useId, useState } from "react";
import { workspaceEmoji, workspaceIdentity } from "./identity";
import { WorkspaceIcon } from "./workspace-icon";
import { WorkspaceIconPicker } from "./workspace-icon-picker";

type Identity = { name: string; icon: string };

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** Holds one of the forms below. */
export function WorkspaceDialog({
  children,
  ...props
}: ComponentProps<typeof Dialog> & { children: ReactNode }) {
  return (
    <Dialog {...props}>
      <DialogContent
        className="max-h-[calc(100dvh-1.5rem)] overflow-y-auto p-5 sm:max-w-85"
        showCloseButton={false}
      >
        {children}
      </DialogContent>
    </Dialog>
  );
}

const FormFooter = ({ children }: { children: ReactNode }) => (
  <DialogFooter className="m-0 flex-row justify-end gap-1.5 border-0 bg-transparent p-0 *:data-[slot=button]:h-9 pointer-coarse:*:data-[slot=button]:h-11">
    {children}
  </DialogFooter>
);

const SaveError = () => (
  <FieldError>
    Couldn’t save this change. Check your connection and try again.
  </FieldError>
);

/** Names a workspace and picks its icon. */
export function WorkspaceForm({
  title,
  submitLabel,
  defaultValue,
  pending = false,
  failed = false,
  onSubmit,
  onDelete,
  onCancel,
}: {
  title: string;
  submitLabel: string;
  defaultValue: Identity;
  pending?: boolean;
  failed?: boolean;
  onSubmit: (value: Identity) => void;
  /** Leave out for a new workspace and for the only one. */
  onDelete?: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(defaultValue.name);
  const [icon, setIcon] = useState(defaultValue.icon);
  const [typedEmoji, setTypedEmoji] = useState("");
  const identity = workspaceIdentity.safeParse({ icon, name });
  const valid =
    identity.success &&
    (!typedEmoji || workspaceEmoji.safeParse(typedEmoji).success);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (valid && !pending) onSubmit(identity.data);
      }}
    >
      <FieldGroup>
        <DialogHeader>
          <DialogTitle className="font-semibold">{title}</DialogTitle>
        </DialogHeader>
        <Field orientation="horizontal">
          <span className="grid size-10 shrink-0 place-items-center rounded-sm bg-secondary">
            <WorkspaceIcon icon={icon} className="size-4.5" />
          </span>
          <Input
            autoFocus
            aria-label="Name"
            autoComplete="off"
            className="h-10"
            maxLength={40}
            placeholder="Name"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <WorkspaceIconPicker
          value={icon}
          onValueChange={setIcon}
          typed={typedEmoji}
          onTypedChange={setTypedEmoji}
        />
        {failed && <SaveError />}
        <FormFooter>
          {onDelete && (
            <Button
              variant="ghost"
              className="mr-auto -ml-2 px-2 text-destructive hover:text-destructive"
              disabled={pending}
              onClick={onDelete}
            >
              Delete…
            </Button>
          )}
          <Button variant="ghost" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid || pending}>
            {submitLabel}
          </Button>
        </FormFooter>
      </FieldGroup>
    </form>
  );
}

/** Says what is about to be lost, and asks to type the name first. */
export function DeleteWorkspaceForm({
  name,
  contents,
  onRetry,
  pending = false,
  failed = false,
  onSubmit,
  onCancel,
}: {
  name: string;
  /** `undefined` while counting, `null` when that failed. */
  contents:
    | { pages: number; folders: number; entries: number }
    | null
    | undefined;
  onRetry: () => void;
  pending?: boolean;
  failed?: boolean;
  onSubmit: () => void;
  onCancel: () => void;
}) {
  const nameId = useId();
  const [typed, setTyped] = useState("");
  const confirmed = !!contents && typed === name;
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (confirmed && !pending) onSubmit();
      }}
    >
      <FieldGroup>
        <DialogHeader>
          <DialogTitle className="wrap-anywhere font-semibold leading-snug">
            Delete {name}?
          </DialogTitle>
          <DialogDescription>
            {contents === null
              ? "Couldn’t check what this workspace contains."
              : contents
                ? `This permanently deletes ${plural(contents.pages, "page", "pages")}, ${plural(contents.folders, "folder", "folders")} and ${plural(contents.entries, "journal entry", "journal entries")}. You can’t undo it.`
                : "Checking what this workspace contains…"}
          </DialogDescription>
        </DialogHeader>
        {contents === null ? (
          <Button variant="outline" className="self-start" onClick={onRetry}>
            Try again
          </Button>
        ) : (
          <Field>
            <FieldLabel className="sr-only" htmlFor={nameId}>
              Type {name} to confirm
            </FieldLabel>
            <Input
              autoFocus
              id={nameId}
              autoComplete="off"
              className="h-10"
              placeholder={`Type “${name}” to confirm`}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </Field>
        )}
        {failed && <SaveError />}
        <FormFooter>
          <Button variant="ghost" disabled={pending} onClick={onCancel}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="destructive"
            disabled={!confirmed || pending}
          >
            Delete workspace
          </Button>
        </FormFooter>
      </FieldGroup>
    </form>
  );
}
