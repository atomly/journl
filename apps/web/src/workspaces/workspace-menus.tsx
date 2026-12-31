"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Kbd } from "@acme/ui/kbd";
import { cn } from "@acme/ui/utils";
import {
  Check,
  ChevronDown,
  Ellipsis,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { type ComponentProps, useState } from "react";
import {
  ShellMenu,
  ShellMenuContent,
  ShellMenuTitle,
  ShellMenuTrigger,
} from "~/components/ui/shell-menu";
import { shortcutFor, useIsMac } from "./use-shortcuts";
import { WorkspaceIcon } from "./workspace-icon";

type Item = { id: string; name: string; icon: string };

type WorkspaceMenuProps = {
  items: Item[];
  current: Item;
  onSelect: (id: string) => void;
  onEdit: (item: Item) => void;
  onCreate: () => void;
};

/** The workspace's name above everything it contains, with a menu. */
export function WorkspaceHeading({
  items,
  current,
  onSelect,
  onEdit,
  onCreate,
  onDelete,
}: WorkspaceMenuProps & { onDelete: (item: Item) => void }) {
  const mac = useIsMac();
  // The only workspace can't be deleted, and there is nowhere to switch to.
  const several = items.length > 1;
  return (
    <h2 className="mx-2 mb-1.5 shrink-0 group-data-[collapsible=icon]:hidden">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              aria-label={`${current.name} workspace`}
              className="group w-full justify-start gap-2.5 pr-2 pl-0.5 font-semibold text-base tracking-tight max-[701px]:h-13"
            >
              <span className="grid size-7.5 shrink-0 place-items-center rounded-xs bg-secondary max-[701px]:size-8.5">
                <WorkspaceIcon icon={current.icon} className="size-4.5" />
              </span>
              <span className="truncate">{current.name}</span>
              <Ellipsis
                aria-hidden
                className="ml-auto text-muted-foreground pointer-fine:opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 group-aria-expanded:opacity-100"
              />
            </Button>
          }
        />
        <DropdownMenuContent className="w-(--anchor-width) rounded-md p-1.5">
          <DropdownMenuItem onClick={() => onEdit(current)}>
            <Pencil />
            Edit workspace
          </DropdownMenuItem>
          <DropdownMenuSeparator className="mx-2 my-1.5" />
          {several && (
            <>
              <DropdownMenuRadioGroup
                aria-label="Switch workspace"
                value={current.id}
                onValueChange={(id: string) => onSelect(id)}
              >
                {items.map((item, index) => {
                  const shortcut = shortcutFor(index, mac);
                  return (
                    <DropdownMenuRadioItem
                      key={item.id}
                      value={item.id}
                      closeOnClick
                      aria-keyshortcuts={shortcut?.aria}
                      className="pr-2 *:data-[slot=dropdown-menu-radio-item-indicator]:static *:data-[slot=dropdown-menu-radio-item-indicator]:order-1 *:data-[slot=dropdown-menu-radio-item-indicator]:ml-auto"
                    >
                      {/* The check comes before the shortcut, so shortcuts line up. */}
                      <WorkspaceIcon icon={item.icon} />
                      <span className="truncate">{item.name}</span>
                      {shortcut && (
                        <DropdownMenuShortcut
                          aria-hidden
                          className="order-2 ml-0 tracking-normal max-[701px]:hidden"
                        >
                          {shortcut.label}
                        </DropdownMenuShortcut>
                      )}
                    </DropdownMenuRadioItem>
                  );
                })}
              </DropdownMenuRadioGroup>
              <DropdownMenuSeparator className="mx-2 my-1.5" />
            </>
          )}
          <DropdownMenuItem onClick={onCreate}>
            <Plus />
            New workspace
          </DropdownMenuItem>
          {several && (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => onDelete(current)}
            >
              <Trash2 />
              Delete workspace…
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </h2>
  );
}

/**
 * The workspace in the header line, before the page's own name. A long name
 * after it does not make it shorter, or it would move when that name loads.
 */
export function WorkspaceCrumb({
  item,
  className,
}: {
  item: Item;
  className?: string;
}) {
  return (
    <span
      data-slot="workspace-crumb"
      className={cn(
        "flex h-8 min-w-0 max-w-[45%] shrink-0 items-center gap-2 text-muted-foreground max-[701px]:max-w-1/2",
        className,
      )}
      title={item.name}
    >
      <WorkspaceIcon icon={item.icon} />
      <span className="truncate">{item.name}</span>
    </span>
  );
}

function MenuRow({ className, ...props }: ComponentProps<typeof Button>) {
  return (
    <Button
      variant="ghost"
      className={cn(
        "h-8.5 min-w-0 flex-1 justify-start gap-2.5 rounded-xs px-2 font-normal aria-[current]:font-semibold max-[701px]:h-12 max-[701px]:text-base [&>svg]:text-muted-foreground aria-[current]:[&>svg]:text-inherit",
        className,
      )}
      {...props}
    />
  );
}

function WorkspaceMenuItem({
  item,
  index,
  active,
  onSelect,
  onEdit,
}: {
  item: Item;
  index: number;
  active: boolean;
  onSelect: () => void;
  onEdit: () => void;
}) {
  const shortcut = shortcutFor(index, useIsMac());
  return (
    <li className="group/item relative flex items-center rounded-xs hover:bg-muted dark:hover:bg-muted/50">
      {/* The whole row switches, including the shortcut beside the name. */}
      <MenuRow
        aria-current={active ? "true" : undefined}
        aria-keyshortcuts={shortcut?.aria}
        className="after:absolute after:inset-0 hover:bg-transparent dark:hover:bg-transparent"
        onClick={onSelect}
      >
        <WorkspaceIcon icon={item.icon} />
        <span className="truncate">{item.name}</span>
        {active && <Check aria-hidden className="size-3.5" />}
      </MenuRow>
      {shortcut && (
        <Kbd
          aria-hidden
          className="mr-2 pointer-fine:group-focus-within/item:invisible pointer-fine:group-hover/item:invisible max-[701px]:hidden"
        >
          {shortcut.label}
        </Kbd>
      )}
      <Button
        variant="ghost"
        size="icon-sm"
        aria-label={`Edit ${item.name}`}
        className="pointer-fine:absolute pointer-coarse:relative pointer-fine:right-0.5 text-muted-foreground pointer-fine:opacity-0 group-focus-within/item:opacity-100 group-hover/item:opacity-100 max-[701px]:size-12"
        onClick={onEdit}
      >
        <Pencil aria-hidden />
      </Button>
    </li>
  );
}

/** What opens `WorkspaceMenu`. */
function WorkspaceMenuButton({
  item,
  className,
  ...props
}: { item: Item } & Omit<ComponentProps<typeof Button>, "children">) {
  return (
    <Button
      variant="ghost"
      aria-label={`Switch workspace, current workspace ${item.name}`}
      title={item.name}
      className={cn(
        "-ml-2 h-8 min-w-0 max-w-[45%] shrink-0 gap-2 rounded-xs pr-1.5 pl-2 font-normal text-[13px] max-[701px]:h-11 max-[701px]:max-w-1/2",
        className,
      )}
      {...props}
      // The trigger of a menu brings a slot of its own.
      data-slot="workspace-crumb"
    >
      <WorkspaceIcon icon={item.icon} />
      <span className="truncate">{item.name}</span>
      <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
    </Button>
  );
}

/** Switches workspace from the header while the sidebar is out of view. */
export function WorkspaceMenu({
  className,
  items,
  current,
  onSelect,
  onEdit,
  onCreate,
}: WorkspaceMenuProps & {
  /** For the button. */
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <ShellMenu open={open} onOpenChange={setOpen}>
      <ShellMenuTrigger
        aria-label={`Switch workspace, current workspace ${current.name}`}
        render={<WorkspaceMenuButton className={className} item={current} />}
      />
      <ShellMenuContent className="min-[701px]:max-h-(--available-height) min-[701px]:w-64 min-[701px]:rounded-md">
        <ShellMenuTitle className="sr-only">Workspaces</ShellMenuTitle>
        <ul className="overflow-y-auto p-1.5 max-[701px]:p-2.5">
          {items.map((item, index) => (
            <WorkspaceMenuItem
              key={item.id}
              item={item}
              index={index}
              active={item.id === current.id}
              onSelect={run(() => onSelect(item.id))}
              onEdit={run(() => onEdit(item))}
            />
          ))}
        </ul>
        <div className="flex border-t p-1.5 max-[701px]:p-2.5">
          <MenuRow onClick={run(onCreate)}>
            <Plus aria-hidden />
            New workspace
          </MenuRow>
        </div>
      </ShellMenuContent>
    </ShellMenu>
  );
}
