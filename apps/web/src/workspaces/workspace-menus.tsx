"use client";

import { Button } from "@acme/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from "@acme/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from "@acme/ui/popover";
import {
  Check,
  ChevronDown,
  Ellipsis,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { useState } from "react";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { shortcutFor, useIsMac } from "./use-shortcuts";
import { WorkspaceIcon } from "./workspace-icon";

type Item = { id: string; name: string; icon: string };

/** The workspace's name above everything it contains, with its own actions. */
export function WorkspaceHeading({
  item,
  onEdit,
  onDelete,
}: {
  item: Item;
  onEdit: () => void;
  /** Leave out for the only workspace, which can't be deleted. */
  onDelete?: () => void;
}) {
  return (
    <h2 className="journl-workspace-heading">
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger
          render={
            <button type="button" aria-label={`${item.name} workspace`}>
              <span className="journl-workspace-heading-icon">
                <WorkspaceIcon icon={item.icon} className="size-[18px]" />
              </span>
              <span className="truncate">{item.name}</span>
              <Ellipsis aria-hidden className="journl-workspace-heading-more" />
            </button>
          }
        />
        <DropdownMenuContent className="w-(--anchor-width) rounded-[14px] p-1.5">
          <DropdownMenuGroup>
            <DropdownMenuItem onClick={onEdit}>
              <Pencil />
              Edit workspace
            </DropdownMenuItem>
            {onDelete && (
              <DropdownMenuItem variant="destructive" onClick={onDelete}>
                <Trash2 />
                Delete workspace…
              </DropdownMenuItem>
            )}
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </h2>
  );
}

/** Switches workspace from the header while the sidebar is out of view. */
export function WorkspaceMenu({
  items,
  current,
  onSelect,
  onEdit,
  onCreate,
}: {
  items: Item[];
  current: Item;
  onSelect: (id: string) => void;
  onEdit: (item: Item) => void;
  onCreate: () => void;
}) {
  const [open, setOpen] = useState(false);
  const mobile = useIsMobile();
  const mac = useIsMac();
  const run = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  const trigger = (
    <Button
      variant="ghost"
      className="journl-crumb-workspace"
      title={current.name}
    />
  );
  const label = (
    <>
      <WorkspaceIcon icon={current.icon} />
      <span className="truncate">{current.name}</span>
      <ChevronDown aria-hidden className="size-3.5 text-muted-foreground" />
    </>
  );
  const name = `Switch workspace, current workspace ${current.name}`;
  const content = (
    <>
      <ul className="journl-workspace-list">
        {items.map((item, index) => {
          const shortcut = shortcutFor(index, mac);
          const active = item.id === current.id;
          return (
            <li key={item.id}>
              <button
                type="button"
                aria-current={active ? "true" : undefined}
                aria-keyshortcuts={shortcut?.aria}
                onClick={run(() => onSelect(item.id))}
              >
                <WorkspaceIcon icon={item.icon} />
                <span className="truncate">{item.name}</span>
                {active && <Check aria-hidden className="size-3.5" />}
              </button>
              {shortcut && <kbd aria-hidden>{shortcut.label}</kbd>}
              <button
                type="button"
                data-edit
                aria-label={`Edit ${item.name}`}
                onClick={run(() => onEdit(item))}
              >
                <Pencil aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <div className="journl-workspace-list border-border border-t">
        <button type="button" onClick={run(onCreate)}>
          <Plus aria-hidden />
          New workspace
        </button>
      </div>
    </>
  );
  if (mobile)
    return (
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogTrigger render={trigger} aria-label={name}>
          {label}
        </DialogTrigger>
        <DialogContent
          data-shell-menu
          data-workspace-menu
          className="flex translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden p-0"
          showCloseButton={false}
        >
          <DialogTitle className="sr-only">Workspaces</DialogTitle>
          {content}
        </DialogContent>
      </Dialog>
    );
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger render={trigger} aria-label={name}>
        {label}
      </PopoverTrigger>
      <PopoverContent
        align="start"
        data-workspace-menu
        className="flex max-h-(--available-height) w-64 flex-col gap-0 overflow-hidden rounded-[14px] p-0"
      >
        <PopoverTitle className="sr-only">Workspaces</PopoverTitle>
        {content}
      </PopoverContent>
    </Popover>
  );
}
