"use client";

import { Button } from "@acme/ui/button";
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandShortcut,
} from "@acme/ui/command";
import { InputGroup, InputGroupAddon } from "@acme/ui/input-group";
import { cn } from "@acme/ui/utils";
import { ChevronDown, Folder, Search } from "lucide-react";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  useState,
} from "react";
import { ResponsivePanel } from "~/components/responsive-panel";
import { listMoveRows, type MoveGroup } from "~/lib/move-destinations";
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
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(
    () => new Set(groups.slice(0, 1).map((group) => group.workspace.id)),
  );
  /** The row that the list selected. Only the list changes it. */
  const [selected, setSelected] = useState("");
  const rows = listMoveRows({ expanded, groups, movingId, query });
  const hasFolders = groups.some((group) => group.folders);

  const expand = (workspaceId: string, open: boolean) =>
    setExpanded((before) => {
      const next = new Set(before);
      if (open) next.add(workspaceId);
      else next.delete(workspaceId);
      return next;
    });
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing) return;
    const row = rows.find(({ id }) => id === selected);
    if (row?.expanded === undefined) return;
    if (event.key !== (row.expanded ? "ArrowLeft" : "ArrowRight")) return;
    expand(row.group.workspace.id, !row.expanded);
    event.preventDefault();
  };

  return (
    <Command
      className="h-auto min-h-0 rounded-none! bg-transparent p-0"
      label={`Move ${label} to`}
      loop
      onKeyDown={onKeyDown}
      onValueChange={setSelected}
      shouldFilter={false}
      value={selected}
    >
      <InputGroup className="h-11 pointer-coarse:h-13 shrink-0 rounded-none border-0 border-border border-b bg-transparent has-[[data-slot=input-group-control]:focus-visible]:border-border has-[[data-slot=input-group-control]:focus-visible]:ring-0 dark:bg-transparent">
        <CommandInput
          appearance="group"
          className="text-ellipsis pointer-fine:text-sm"
          onValueChange={setQuery}
          placeholder={`Move “${label}” to…`}
          value={query}
        />
        <InputGroupAddon className="pl-3.5">
          <Search aria-hidden />
        </InputGroupAddon>
      </InputGroup>
      <CommandList
        className={cn(
          "max-h-none min-h-0 overscroll-contain",
          rows.length && "p-1",
        )}
        label="Places"
        // Pressing a row doesn't take focus away from the search field.
        onMouseDown={(event) => event.preventDefault()}
      >
        {groups.map(({ workspace }) => {
          const own = rows.filter((row) => row.group.workspace === workspace);
          if (!own.length) return null;
          return (
            <CommandGroup
              key={workspace.id}
              className="p-0 **:[[cmdk-group-heading]]:p-0 **:[[cmdk-group-heading]]:text-foreground **:[[cmdk-group-heading]]:text-sm"
              heading={
                own[0]?.heading && (
                  <div className="flex min-h-9 pointer-coarse:min-h-11 items-center gap-2 px-2 py-1.5">
                    <WorkspaceIcon
                      icon={workspace.icon}
                      className="size-4 shrink-0"
                    />
                    <span className="min-w-0 truncate font-semibold">
                      {workspace.name}
                    </span>
                  </div>
                )
              }
            >
              {own.map((row) =>
                row.heading ? null : (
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
                        row.expanded !== undefined &&
                          "pointer-coarse:pr-12 pr-10",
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
                        onClick={() =>
                          expand(row.group.workspace.id, !row.expanded)
                        }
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
                ),
              )}
            </CommandGroup>
          );
        })}
      </CommandList>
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
