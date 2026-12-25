"use client";

import { Button } from "@acme/ui/button";
import {
  Command,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@acme/ui/command";
import { Dialog, DialogContent, DialogTitle } from "@acme/ui/dialog";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@acme/ui/input-group";
import { Popover, PopoverContent, PopoverTitle } from "@acme/ui/popover";
import { cn } from "@acme/ui/utils";
import { ChevronDown, Folder, Search } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import {
  firstMoveRow,
  listMoveRows,
  type MoveGroup,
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
  const input = useRef<HTMLInputElement>(null);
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

  // `CommandInput` would do this, but cmdk only follows a selection that it made
  // itself. This list chooses its own first row, so screen readers would miss it.
  useEffect(() => {
    const option = [
      ...(list.current?.querySelectorAll<HTMLElement>("[cmdk-item]") ?? []),
    ].find((item) => item.dataset.value === active?.id);
    const point = (name: string, to: HTMLElement | null | undefined) =>
      to
        ? input.current?.setAttribute(name, to.id)
        : input.current?.removeAttribute(name);
    point("aria-controls", list.current);
    point("aria-activedescendant", option);
  });

  const expand = (workspaceId: string, open: boolean) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (open) next.add(workspaceId);
      else next.delete(workspaceId);
      return next;
    });
  const onKeyDown = (event: KeyboardEvent) => {
    if (query || !active || event.nativeEvent.isComposing) return;
    const { workspace } = active.group;
    if (event.key === "ArrowLeft" && expanded.has(workspace.id)) {
      expand(workspace.id, false);
      setChosen(`${workspace.id}/`);
    } else if (event.key === "ArrowRight" && active.expanded === false)
      expand(workspace.id, true);
    else return;
    event.preventDefault();
  };

  return (
    <Command
      className="h-auto min-h-0 rounded-none! bg-transparent p-0"
      loop
      onKeyDown={onKeyDown}
      onValueChange={setChosen}
      shouldFilter={false}
      value={active?.id ?? ""}
    >
      <InputGroup className="h-11 pointer-coarse:h-13 shrink-0 rounded-none border-0 border-border border-b bg-transparent has-[[data-slot=input-group-control]:focus-visible]:border-border has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-transparent">
        <InputGroupInput
          ref={input}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={rows.length > 0}
          aria-label={`Move ${label} to`}
          autoComplete="off"
          className="text-ellipsis pointer-fine:text-sm"
          onChange={(event) => {
            setQuery(event.target.value);
            setChosen(undefined);
          }}
          placeholder={`Move “${label}” to…`}
          spellCheck={false}
          value={query}
        />
        <InputGroupAddon className="pl-3.5">
          <Search aria-hidden />
        </InputGroupAddon>
      </InputGroup>
      {rows.length > 0 && (
        <CommandList
          ref={list}
          className="max-h-none min-h-0 overscroll-contain p-1"
          label="Places"
          // Pressing a row doesn't take focus away from the search field.
          onMouseDown={(event) => event.preventDefault()}
        >
          {rows.map((row) => (
            <div key={row.id} role="presentation" className="relative">
              <CommandItem
                aria-description={
                  row.expanded === undefined
                    ? undefined
                    : row.expanded
                      ? "Left arrow hides its folders"
                      : "Right arrow shows its folders"
                }
                className={cn(
                  "min-h-9 pointer-coarse:min-h-11 cursor-pointer pl-[calc(var(--spacing)*(2+var(--level)*3.5))] data-[disabled=true]:text-muted-foreground data-[disabled=true]:opacity-100",
                  row.expanded !== undefined && "pointer-coarse:pr-12 pr-10",
                )}
                disabled={row.disabled}
                onSelect={() =>
                  onChoose({
                    folderId: row.folderId,
                    workspace: row.group.workspace,
                  })
                }
                style={{ "--level": row.depth }}
                value={row.id}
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
                <CommandShortcut className="shrink-0 pl-2 tracking-normal">
                  {row.here
                    ? "Here now"
                    : row.folderId === null && row.group.unavailable}
                </CommandShortcut>
              </CommandItem>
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
        </CommandList>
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
    </Command>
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
        className="flex max-h-[min(--spacing(108),var(--available-height))] w-75 flex-col gap-0 overflow-hidden p-0"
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
