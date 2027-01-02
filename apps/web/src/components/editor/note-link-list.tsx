"use client";

import { SuggestionList } from "@acme/better-editor/ui/suggestion-list";
import { CommandGroup, CommandItem, CommandShortcut } from "@acme/ui/command";
import { cn } from "cn";
import { Calendar, FileText, Layers } from "lucide-react";
import type { ComponentProps } from "react";
import { journalDay, journalTitle } from "~/lib/journal-date";
import { pageName } from "~/lib/page-and-folder-names";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";

export type LinkableNote = {
  documentId: string;
  folder: string | null;
  href: string;
  kind: "page" | "journal";
  title: string;
  workspaceId: string;
};

type Workspace = { icon: string; id: string; name: string };

const SCOPE = "scope";

/** The notes that `@` finds. Focus stays in the editor, which sends the keys. */
export function NoteLinkList({
  active,
  everywhere,
  notes,
  onActiveChange,
  onPick,
  query,
  status = "ready",
  today,
  workspace,
  workspaces,
  className,
  ...props
}: Omit<
  ComponentProps<typeof SuggestionList>,
  "active" | "busy" | "label" | "onActiveChange" | "status"
> & {
  /** Position of the active row. The row after the notes changes the scope. */
  active: number;
  /** Whether the notes come from every workspace, or only from `workspace`. */
  everywhere: boolean;
  notes: readonly LinkableNote[];
  onActiveChange: (index: number) => void;
  onPick: (index: number) => void;
  query: string;
  status?: "loading" | "failed" | "ready";
  today: string;
  workspace: Workspace | undefined;
  workspaces: readonly Workspace[];
}) {
  const switchable = workspaces.length > 1 ? workspace : undefined;
  return (
    <SuggestionList
      {...props}
      active={notes[active]?.documentId ?? (switchable && SCOPE)}
      busy={status === "loading"}
      className={cn("w-80 max-w-[calc(100vw-1rem)]", className)}
      label="Link to a note"
      onActiveChange={(value) => {
        const index = notes.findIndex((note) => note.documentId === value);
        onActiveChange(index < 0 ? notes.length : index);
      }}
      status={
        notes.length
          ? undefined
          : status === "loading"
            ? "Loading notes…"
            : status === "failed"
              ? "Couldn’t load your notes. Check your connection."
              : query
                ? `Nothing in ${everywhere ? "any workspace" : (workspace?.name ?? "your notes")} matches “${query}”`
                : "No other notes here yet"
      }
    >
      {notes.length > 0 && (
        <CommandGroup className="p-0" heading={query ? undefined : "Recent"}>
          {notes.map((note, index) => {
            const home = workspaces.find(
              (item) => item.id === note.workspaceId,
            );
            const title =
              note.kind === "journal"
                ? journalTitle(note.title)
                : pageName(note.title);
            return (
              <CommandItem
                key={note.documentId}
                // Never scroll behind the row that changes the scope.
                className="scroll-mb-12 max-md:min-h-11 max-md:scroll-mb-14"
                onSelect={() => onPick(index)}
                value={note.documentId}
              >
                {note.kind === "journal" ? (
                  <Calendar className="text-muted-foreground" />
                ) : (
                  <FileText className="text-muted-foreground" />
                )}
                <span className="min-w-0 truncate">
                  <Match query={query}>{title}</Match>
                </span>
                <CommandShortcut className="flex max-w-2/5 shrink-0 items-center gap-1.5 pl-2 tracking-normal">
                  {everywhere && home ? (
                    <>
                      <WorkspaceIcon icon={home.icon} className="size-3" />
                      <span className="truncate">{home.name}</span>
                    </>
                  ) : (
                    <span className="truncate">
                      {note.kind === "journal"
                        ? journalDay(note.title, today)
                        : note.folder}
                    </span>
                  )}
                </CommandShortcut>
              </CommandItem>
            );
          })}
        </CommandGroup>
      )}
      {switchable && (
        <CommandGroup className="sticky bottom-0 not-first:mt-1 rounded-none not-first:border-t bg-glass-popup-bar p-0 not-first:pt-1">
          <CommandItem
            className="max-md:min-h-11"
            onSelect={() => onPick(notes.length)}
            value={SCOPE}
          >
            {everywhere ? (
              <WorkspaceIcon
                icon={switchable.icon}
                className="text-muted-foreground"
              />
            ) : (
              <Layers className="text-muted-foreground" />
            )}
            <span className="truncate">
              {everywhere
                ? `Only search ${switchable.name}`
                : "Search all workspaces"}
            </span>
          </CommandItem>
        </CommandGroup>
      )}
    </SuggestionList>
  );
}

function Match({ children, query }: { children: string; query: string }) {
  const at = query ? children.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return children;
  const end = at + query.length;
  return (
    <>
      {children.slice(0, at)}
      <b className="font-semibold">{children.slice(at, end)}</b>
      {children.slice(end)}
    </>
  );
}
