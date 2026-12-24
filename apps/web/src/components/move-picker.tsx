"use client";

import { Dialog, DialogContent, DialogTitle } from "@acme/ui/dialog";
import { Popover, PopoverContent, PopoverTitle } from "@acme/ui/popover";
import { cn } from "@acme/ui/utils";
import { ChevronDown, Folder, Search } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import {
  firstMoveRow,
  listMoveRows,
  type MoveGroup,
  type MoveRow,
} from "~/lib/move-destinations";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";

export type MoveChoice = {
  /** `null` means the top of the workspace. */
  folderId: string | null;
  workspace: MoveGroup["workspace"];
};

type MoveListProps = {
  /** Workspaces in order. The first one starts expanded. */
  groups: readonly MoveGroup[];
  label: string;
  movingId?: string;
  onChoose: (choice: MoveChoice) => void;
  /** Shown under the list, such as a load that failed. */
  status?: ReactNode;
};

/** One list with every workspace and folder. One press on a row moves. */
function MoveList({
  groups,
  label,
  movingId,
  onChoose,
  status,
}: MoveListProps) {
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(groups.slice(0, 1).map((group) => group.workspace.id)),
  );
  const [chosen, setChosen] = useState<string>();
  const rows = listMoveRows({ expanded, groups, movingId, query });
  const active =
    rows.find((row) => row.id === chosen && !row.disabled) ??
    firstMoveRow(rows, query);
  const hasFolders = groups.some((group) => group.folders);

  const reveal = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: follow the active row.
  useEffect(() => {
    // A row under the pointer is in view already.
    if (reveal.current)
      list.current
        ?.querySelector('[aria-selected="true"]')
        ?.scrollIntoView({ block: "nearest" });
    reveal.current = false;
  }, [active?.id]);

  const expand = (workspaceId: string, open: boolean) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (open) next.add(workspaceId);
      else next.delete(workspaceId);
      return next;
    });
  const choose = (row: MoveRow | undefined) => {
    if (row && !row.disabled)
      onChoose({ folderId: row.folderId, workspace: row.group.workspace });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    // An input method uses these keys to pick its own suggestions.
    if (event.nativeEvent.isComposing) return;
    const { key } = event;
    if (key === "ArrowDown" || key === "ArrowUp") {
      const free = rows.filter((row) => !row.disabled);
      const at = free.findIndex((row) => row.id === active?.id);
      const step = key === "ArrowDown" ? 1 : -1;
      const next = free[(at + step + free.length) % free.length];
      reveal.current = true;
      setChosen(next?.id);
    } else if (key === "Enter") choose(active);
    else if (key === "ArrowLeft" && !query && active) {
      const { workspace } = active.group;
      if (!expanded.has(workspace.id)) return;
      expand(workspace.id, false);
      setChosen(`${workspace.id}/`);
    } else if (key === "ArrowRight" && !query && active?.expanded === false)
      expand(active.group.workspace.id, true);
    else return;
    event.preventDefault();
  };

  const note = (row: MoveRow) =>
    row.here ? "Here now" : row.folderId === null && row.group.unavailable;

  return (
    <>
      <div className="flex h-11 pointer-coarse:h-13 shrink-0 items-center gap-2 border-b px-3.5 text-muted-foreground">
        <Search aria-hidden className="size-[15px] shrink-0" />
        <input
          role="combobox"
          aria-activedescendant={active && `${id}-${active.id}`}
          aria-autocomplete="list"
          aria-controls={id}
          aria-expanded
          aria-haspopup="tree"
          aria-label={`Move ${label} to`}
          autoComplete="off"
          className="h-full min-w-0 flex-1 text-ellipsis bg-transparent pointer-coarse:text-base text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(undefined);
          }}
          onKeyDown={onKeyDown}
          placeholder={`Move “${label}” to…`}
          spellCheck={false}
          value={query}
        />
      </div>
      <div
        ref={list}
        id={id}
        role="tree"
        aria-label="Places"
        className="min-h-0 overflow-y-auto overscroll-contain p-1.5"
      >
        {rows.map((row) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: focus stays in the search field, which handles the keys.
          <div
            key={row.id}
            id={`${id}-${row.id}`}
            role="treeitem"
            aria-disabled={row.disabled || undefined}
            aria-expanded={row.expanded}
            aria-labelledby={`${id}-${row.id}-name ${id}-${row.id}-note`}
            aria-level={row.depth + 1}
            aria-selected={row === active}
            tabIndex={-1}
            onClick={() => choose(row)}
            // Pressing a row doesn't take focus away from the search field.
            onMouseDown={(event) => event.preventDefault()}
            onPointerMove={() => {
              if (!row.disabled && row !== active) setChosen(row.id);
            }}
            className="flex h-[34px] pointer-coarse:h-[46px] cursor-pointer items-center gap-2 rounded-lg pr-2 pl-[calc(8px+var(--depth)*14px)] pointer-coarse:text-[15px] text-[13.5px] outline-none aria-disabled:cursor-default aria-disabled:text-muted-foreground aria-selected:bg-foreground/7 dark:aria-selected:bg-foreground/11 [&:not(:first-child)[data-workspace]]:mt-1"
            data-workspace={row.folderId === null || undefined}
            style={{ "--depth": row.depth }}
          >
            {row.folderId === null ? (
              <WorkspaceIcon
                icon={row.group.workspace.icon}
                className="size-[15px]"
              />
            ) : (
              <Folder
                aria-hidden
                className="size-[15px] shrink-0 text-muted-foreground"
              />
            )}
            <span
              id={`${id}-${row.id}-name`}
              className={cn(
                "min-w-0 truncate",
                row.folderId === null && "font-semibold",
              )}
            >
              {row.label}
            </span>{" "}
            <span className="ml-auto flex shrink-0 items-center gap-1 pl-2 text-[11.5px] text-muted-foreground">
              <span id={`${id}-${row.id}-note`}>{note(row)}</span>
              {row.expanded !== undefined && (
                <button
                  type="button"
                  // The arrow keys do this from the search field.
                  tabIndex={-1}
                  aria-label={`${row.expanded ? "Hide" : "Show"} folders in ${row.label}`}
                  className="-mr-1 flex pointer-coarse:size-10 size-[26px] items-center justify-center rounded-md hover:bg-foreground/10"
                  onClick={(event) => {
                    event.stopPropagation();
                    expand(row.group.workspace.id, !row.expanded);
                  }}
                >
                  <ChevronDown
                    aria-hidden
                    className={cn(
                      "size-[13px] transition-transform duration-150 motion-reduce:transition-none",
                      !row.expanded && "-rotate-90",
                    )}
                  />
                </button>
              )}
            </span>
          </div>
        ))}
      </div>
      {(status || !rows.length) && (
        <p
          role="status"
          className="shrink-0 px-3.5 pb-3.5 text-[13.5px] text-muted-foreground"
        >
          {rows.length
            ? status
            : `No ${hasFolders ? "folder or " : ""}workspace by that name`}
        </p>
      )}
    </>
  );
}

/**
 * Choose where something goes. A small panel beside it, or a sheet at the
 * bottom of a phone.
 */
export function MovePicker({
  anchor,
  finalFocus,
  onOpenChange,
  open,
  side = "right",
  ...list
}: MoveListProps & {
  /** What moves, on screen. */
  anchor: Element | null;
  finalFocus?: ComponentProps<typeof PopoverContent>["finalFocus"];
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** Where the panel has room. It moves itself when there is none. */
  side?: "bottom" | "right";
}) {
  const phone = useIsMobile();
  const sheet = useRef<HTMLDivElement>(null);
  const title = `Move ${list.label}`;
  if (phone)
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent
          ref={sheet}
          data-shell-menu
          // On a phone the sidebar is a dialog too.
          dimNested
          className="flex translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0"
          finalFocus={finalFocus}
          // The keyboard would cover half of the list. It opens on a tap.
          initialFocus={sheet}
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">{title}</DialogTitle>
          <MoveList {...list} />
        </DialogContent>
      </Dialog>
    );
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverContent
        align={side === "right" ? "start" : "end"}
        alignOffset={side === "right" ? -6 : 0}
        anchor={anchor}
        className="max-h-[min(430px,var(--available-height))] w-[300px] gap-0 overflow-hidden p-0"
        collisionPadding={12}
        finalFocus={finalFocus}
        side={side}
        sideOffset={side === "right" ? 14 : 4}
      >
        <PopoverTitle className="sr-only">{title}</PopoverTitle>
        <MoveList {...list} />
      </PopoverContent>
    </Popover>
  );
}
