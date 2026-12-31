"use client";

import { Button } from "@acme/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@acme/ui/input-group";
import { cn } from "@acme/ui/utils";
import { ChevronDown, Folder, Search } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useRef,
  useState,
} from "react";
import { ResponsivePanel } from "~/components/responsive-panel";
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
  /** Where the mouse was last seen on the list. */
  const mouse = useRef<string>(undefined);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(groups.slice(0, 1).map((group) => group.workspace.id)),
  );
  const [chosen, setChosen] = useState<string>();
  const rows = listMoveRows({ expanded, groups, movingId, query });
  const free = rows.filter((row) => !row.disabled);
  const active =
    free.find((row) => row.id === chosen) ?? firstMoveRow(rows, query);
  const hasFolders = groups.some((group) => group.folders);
  const idOf = (row: MoveRow) => `${id}-${row.id}`;
  const choose = ({ folderId, group }: MoveRow) =>
    onChoose({ folderId, workspace: group.workspace });

  const expand = (workspaceId: string, open: boolean) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (open) next.add(workspaceId);
      else next.delete(workspaceId);
      return next;
    });
  const onKeyDown = (event: KeyboardEvent) => {
    if (!active || event.nativeEvent.isComposing) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey)
      return;
    const { workspace } = active.group;
    const at = free.indexOf(active);
    const next = {
      ArrowDown: free[at + 1] ?? free[0],
      ArrowUp: free.at(at - 1),
      End: free.at(-1),
      Home: free[0],
    }[event.key];
    if (next) {
      setChosen(next.id);
      list.current?.children[rows.indexOf(next)]?.scrollIntoView({
        block: "nearest",
      });
    } else if (event.key === "Enter") choose(active);
    else if (query) return;
    else if (event.key === "ArrowLeft" && expanded.has(workspace.id)) {
      expand(workspace.id, false);
      setChosen(`${workspace.id}/`);
    } else if (event.key === "ArrowRight" && active.expanded === false)
      expand(workspace.id, true);
    else return;
    event.preventDefault();
  };

  return (
    <div className="flex min-h-0 w-full flex-col overflow-hidden">
      <InputGroup className="h-11 pointer-coarse:h-13 shrink-0 rounded-none border-0 border-border border-b bg-transparent has-[[data-slot=input-group-control]:focus-visible]:border-border has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-transparent">
        <InputGroupInput
          role="combobox"
          aria-activedescendant={active && idOf(active)}
          aria-autocomplete="list"
          aria-controls={rows.length ? id : undefined}
          aria-expanded={rows.length > 0}
          aria-label={`Move ${label} to`}
          autoComplete="off"
          className="text-ellipsis pointer-fine:text-sm"
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(undefined);
            list.current?.scrollTo({ top: 0 });
          }}
          onKeyDown={onKeyDown}
          placeholder={`Move “${label}” to…`}
          spellCheck={false}
          value={query}
        />
        <InputGroupAddon className="pl-3.5">
          <Search aria-hidden />
        </InputGroupAddon>
      </InputGroup>
      {rows.length > 0 && (
        <div
          ref={list}
          id={id}
          role="listbox"
          aria-label="Places"
          className="no-scrollbar min-h-0 scroll-py-1 overflow-y-auto overflow-x-hidden overscroll-contain p-1"
          onPointerEnter={(event) => {
            // The panel can open under a mouse that rests.
            mouse.current ??= `${event.clientX} ${event.clientY}`;
          }}
          // Pressing a row doesn't take focus away from the search field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {rows.map((row) => (
            <div key={row.id} role="presentation" className="relative">
              {/* biome-ignore lint/a11y/useKeyWithClickEvents: The search field has the focus and answers the keys. */}
              <div
                id={idOf(row)}
                role="option"
                tabIndex={-1}
                aria-description={
                  row.expanded === undefined
                    ? undefined
                    : row.expanded
                      ? "Left arrow hides its folders"
                      : "Right arrow shows its folders"
                }
                aria-disabled={row.disabled}
                aria-selected={row === active}
                className={cn(
                  "group/row relative flex min-h-9 pointer-coarse:min-h-11 cursor-pointer select-none items-center gap-2 rounded-sm py-1.5 pr-2 pl-[calc(var(--spacing)*(2+var(--level)*3.5))] text-sm outline-hidden aria-disabled:pointer-events-none aria-disabled:text-muted-foreground aria-selected:bg-muted aria-selected:text-foreground [&>svg]:pointer-events-none [&>svg]:size-4 [&>svg]:shrink-0 aria-selected:[&>svg]:text-foreground",
                  row.expanded !== undefined && "pointer-coarse:pr-12 pr-10",
                )}
                onClick={row.disabled ? undefined : () => choose(row)}
                onPointerMove={(event) => {
                  // WebKit also sends this when the list scrolls under a mouse
                  // that rests, and says that a real one moved by 0 too.
                  const place = `${event.clientX} ${event.clientY}`;
                  if (place !== mouse.current) setChosen(row.id);
                  mouse.current = place;
                }}
                style={{ "--level": row.depth }}
              >
                {row.folderId === null ? (
                  <WorkspaceIcon icon={row.group.workspace.icon} />
                ) : (
                  <Folder aria-hidden className="text-muted-foreground" />
                )}
                <span
                  className={cn(
                    "min-w-0 truncate",
                    row.folderId === null && "font-semibold",
                  )}
                >
                  {row.label}
                </span>{" "}
                <span className="ml-auto shrink-0 pl-2 text-muted-foreground text-xs group-aria-selected/row:text-foreground">
                  {row.here
                    ? "Here now"
                    : row.folderId === null && row.group.unavailable}
                </span>
              </div>
              {row.expanded !== undefined && (
                // A list may only contain its rows, so this is for pointers.
                // The arrow keys do the same from the search field.
                <Button
                  aria-hidden
                  className="absolute inset-y-0 right-1 my-auto text-muted-foreground"
                  data-toggle-folders={row.label}
                  onClick={() => expand(row.group.workspace.id, !row.expanded)}
                  size="icon-sm"
                  tabIndex={-1}
                  variant="ghost"
                >
                  <ChevronDown
                    className={cn(
                      "transition-transform motion-reduce:transition-none",
                      !row.expanded && "-rotate-90",
                    )}
                  />
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      {(status || !rows.length) && (
        <p
          role="status"
          className="shrink-0 px-3.5 py-3.5 text-muted-foreground text-sm"
        >
          {rows.length
            ? status
            : `No ${hasFolders ? "folder or " : ""}workspace by that name`}
        </p>
      )}
    </div>
  );
}

/** Choose where something goes. */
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
  finalFocus?: ComponentProps<typeof ResponsivePanel>["finalFocus"];
  onOpenChange: (open: boolean) => void;
  open: boolean;
  /** Where the panel has room. It moves itself when there is none. */
  side?: "bottom" | "right";
}) {
  const beside = side === "right";
  return (
    <ResponsivePanel
      align={beside ? "start" : "end"}
      alignOffset={beside ? -6 : 0}
      anchor={anchor}
      className="w-75"
      finalFocus={finalFocus}
      onOpenChange={onOpenChange}
      open={open}
      side={side}
      sideOffset={beside ? 14 : 4}
      title={`Move ${list.label}`}
    >
      <MoveList {...list} />
    </ResponsivePanel>
  );
}
