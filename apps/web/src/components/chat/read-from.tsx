"use client";

import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { ChevronDown, Layers } from "lucide-react";
import { useContext } from "react";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";
import { ChatSurfaceContext } from "./chat-surface";

type Workspace = { icon: string; id: string; name: string };
type Sources = {
  /** The workspace on screen. */
  activeId?: string;
  list: readonly Workspace[];
  readFrom: "all" | readonly string[];
};

/** The workspaces that Journl reads, or nothing while there is only one. */
function choiceOf({ activeId, list, readFrom }: Sources) {
  if (list.length < 2) return;
  const selected = list.filter(
    (item) => readFrom === "all" || readFrom.includes(item.id),
  );
  const active = list.find((item) => item.id === activeId);
  return {
    active,
    all: readFrom === "all",
    /** Journl only edits a workspace that it may also read. */
    canEdit: !active || selected.includes(active),
    selected,
  };
}

/** Choose what Journl reads. There is nothing to choose with one workspace. */
export function ReadFrom({
  disabled = false,
  onChange,
  ...sources
}: Sources & {
  disabled?: boolean;
  onChange: (readFrom: "all" | string[]) => void;
}) {
  const container = useContext(ChatSurfaceContext);
  const choice = choiceOf(sources);
  if (!choice) return null;
  const { list } = sources;
  const { active, all, canEdit, selected } = choice;
  const [only] = selected;
  const label = all
    ? "All workspaces"
    : selected.length === 1
      ? only?.name
      : `${selected.length || "No"} workspaces`;
  const toggle = (id: string, checked: boolean) => {
    const ids = list
      .map((item) => item.id)
      .filter((item) =>
        item === id ? checked : selected.some((entry) => entry.id === item),
      );
    onChange(ids.length === list.length ? "all" : ids);
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={disabled}
        aria-label={`Read from ${label}`}
        className="journl-chat-chip"
      >
        {selected.length === 1 && only ? (
          <WorkspaceIcon icon={only.icon} />
        ) : (
          <Layers aria-hidden />
        )}
        <span className="truncate">{label}</span>
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        container={container ?? undefined}
        className="w-64 rounded-xl"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>Read from</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            closeOnClick={false}
            checked={all}
            onCheckedChange={(checked) =>
              onChange(checked ? "all" : active ? [active.id] : [])
            }
          >
            <Layers aria-hidden />
            All workspaces
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup className="max-h-60 overflow-y-auto">
          {list.map((item) => (
            <DropdownMenuCheckboxItem
              key={item.id}
              closeOnClick={false}
              checked={selected.includes(item)}
              onCheckedChange={(checked) => toggle(item.id, checked)}
            >
              <WorkspaceIcon icon={item.icon} />
              <span className="truncate">{item.name}</span>
              {item === active && (
                <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
                  Current
                </span>
              )}
            </DropdownMenuCheckboxItem>
          ))}
        </DropdownMenuGroup>
        {active && (
          <>
            <DropdownMenuSeparator />
            <p className="px-2 pt-0.5 pb-1.5 text-muted-foreground text-xs">
              {canEdit
                ? `Journl only edits in ${active.name}, where you are now.`
                : `Select ${active.name} to let Journl edit here.`}
            </p>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Says why Journl can't edit what is on screen. */
export function ReadOnlyNote(sources: Sources) {
  const choice = choiceOf(sources);
  if (!choice?.active || choice.canEdit) return null;
  return (
    <p role="status" className="px-1 text-muted-foreground text-xs">
      Journl can’t edit here, because {choice.active.name} isn’t selected.
    </p>
  );
}
