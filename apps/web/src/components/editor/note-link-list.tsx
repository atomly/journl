"use client";

import { cn } from "cn";
import { Calendar, FileText, Layers } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useRef } from "react";
import { journalDay, journalTitle } from "~/lib/journal-date";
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

/** The notes that `@` finds. Focus stays in the editor, which sends the keys. */
export function NoteLinkList({
  active,
  everywhere,
  id,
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
}: Omit<ComponentProps<"div">, "id"> & {
  /** Position of the selected row. The row after the notes changes the scope. */
  active: number;
  /** Whether the notes come from every workspace, or only from `workspace`. */
  everywhere: boolean;
  id: string;
  notes: readonly LinkableNote[];
  onActiveChange: (index: number) => void;
  onPick: (index: number) => void;
  query: string;
  status?: "loading" | "failed" | "ready";
  today: string;
  workspace: Workspace | undefined;
  workspaces: readonly Workspace[];
}) {
  const list = useRef<HTMLDivElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the selected row, also when the rows change.
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [active, notes]);
  const row = (index: number) => ({
    active: index === active,
    id: `${id}-${index}`,
    onClick: () => onPick(index),
    onMouseMove: () => {
      if (index !== active) onActiveChange(index);
    },
  });
  const switchable = workspaces.length > 1 ? workspace : undefined;
  return (
    <div
      {...props}
      className={cn(
        "z-50 flex w-80 max-w-[calc(100vw-1rem)] flex-col rounded-[10px] border bg-popover p-1 text-[13.5px] text-popover-foreground shadow-[0_12px_32px_#0003,0_2px_6px_#0001] max-md:rounded-[14px] max-md:p-[5px] max-md:text-[15px] dark:shadow-[0_12px_32px_#000a]",
        className,
      )}
    >
      {!notes.length && (
        <div role="status" className="px-2.5 py-2 text-muted-foreground">
          {status === "loading"
            ? "Loading notes…"
            : status === "failed"
              ? "Couldn’t load your notes. Check your connection."
              : query
                ? `Nothing in ${everywhere ? "any workspace" : (workspace?.name ?? "your notes")} matches “${query}”`
                : "No other notes here yet"}
        </div>
      )}
      {(notes.length > 0 || switchable) && (
        <div
          id={id}
          role="listbox"
          aria-label="Link to a note"
          aria-busy={status === "loading"}
          className="flex min-h-0 flex-col"
        >
          <div
            ref={list}
            role="presentation"
            className="no-scrollbar max-h-[246px] min-h-0 overflow-y-auto overscroll-contain max-md:max-h-44"
          >
            {!query && notes.length > 0 && (
              <div
                role="presentation"
                className="px-2.5 pt-1.5 pb-1 text-muted-foreground text-xs"
              >
                Recent
              </div>
            )}
            {notes.map((note, index) => {
              const home = workspaces.find(
                (item) => item.id === note.workspaceId,
              );
              const Icon = note.kind === "journal" ? Calendar : FileText;
              const title =
                note.kind === "journal"
                  ? journalTitle(note.title)
                  : note.title || "New page";
              return (
                <Row key={note.documentId} {...row(index)}>
                  <Icon
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                  <span className="min-w-0 truncate">
                    <Match query={query}>{title}</Match>
                  </span>
                  <span className="ml-auto flex max-w-[44%] shrink-0 items-center gap-1.5 pl-2 text-[12.5px] text-muted-foreground">
                    {everywhere && home ? (
                      <>
                        <WorkspaceIcon
                          icon={home.icon}
                          className="size-[13px]"
                        />
                        <span className="truncate">{home.name}</span>
                      </>
                    ) : (
                      <span className="truncate">
                        {note.kind === "journal"
                          ? journalDay(note.title, today)
                          : note.folder}
                      </span>
                    )}
                  </span>
                </Row>
              );
            })}
          </div>
          {switchable && (
            <>
              <div role="presentation" className="mx-1.5 my-1 border-t" />
              <Row {...row(notes.length)}>
                {everywhere ? (
                  <WorkspaceIcon
                    icon={switchable.icon}
                    className="text-muted-foreground"
                  />
                ) : (
                  <Layers
                    aria-hidden
                    className="size-4 shrink-0 text-muted-foreground"
                  />
                )}
                <span className="truncate">
                  {everywhere
                    ? `Only search ${switchable.name}`
                    : "Search all workspaces"}
                </span>
              </Row>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function Row({
  active,
  children,
  ...props
}: ComponentProps<"button"> & { active: boolean; children: ReactNode }) {
  return (
    <button
      {...props}
      type="button"
      role="option"
      aria-selected={active}
      tabIndex={-1}
      // Keep the caret, and on a phone the keyboard, in the text.
      onMouseDown={(event) => event.preventDefault()}
      className="flex h-9 w-full shrink-0 items-center gap-2.5 rounded-[7px] px-2.5 text-left aria-selected:bg-foreground/7 max-md:h-11 dark:aria-selected:bg-foreground/11"
    >
      {children}
    </button>
  );
}

function Match({ children, query }: { children: string; query: string }) {
  const at = query ? children.toLowerCase().indexOf(query.toLowerCase()) : -1;
  if (at < 0) return children;
  const end = at + query.length;
  return (
    <>
      {children.slice(0, at)}
      <b className="font-[680]">{children.slice(at, end)}</b>
      {children.slice(end)}
    </>
  );
}
