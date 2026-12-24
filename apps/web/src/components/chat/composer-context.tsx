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
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { cn } from "@acme/ui/utils";
import { ChevronDown, Layers } from "lucide-react";
import {
  type ComponentProps,
  type ReactNode,
  useContext,
  useSyncExternalStore,
} from "react";
import type { JournlReasoning } from "~/ai/mastra/agents/journl-agent-reasoning";
import { useChatActions } from "~/components/chat/chat-presentation";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useJournlChat } from "~/hooks/use-journl-chat";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";
import { ChatSurfaceContext } from "./chat-surface";

const REASONING_MODES = ["instant", "thinking"] satisfies JournlReasoning[];

const REASONING_MODE_LABELS = {
  instant: "Instant",
  thinking: "Thinking",
} as const;

type ComposerReasoningProps = {
  children: ReactNode;
};

export function ComposerReasoning({ children }: ComposerReasoningProps) {
  const { getReasoning, setReasoning, subscribe } = useJournlAgent();
  const reasoning = useSyncExternalStore(subscribe, getReasoning, getReasoning);
  const { exceeded } = useChatActions();
  function handleReasoningModeChange(value: JournlReasoning) {
    setReasoning(value);
  }

  return (
    <Select
      items={REASONING_MODE_LABELS}
      disabled={Boolean(exceeded)}
      value={reasoning}
      onValueChange={(value) => {
        if (value) handleReasoningModeChange(value);
      }}
    >
      {children}
    </Select>
  );
}

type ComposerReasoningTriggerProps = Omit<
  ComponentProps<typeof SelectTrigger>,
  "children"
>;

export function ComposerReasoningTrigger({
  className,
  size = "sm",
  "aria-label": ariaLabel = "Reasoning mode",
  ...props
}: ComposerReasoningTriggerProps) {
  return (
    <SelectTrigger
      size={size}
      aria-label={ariaLabel}
      className={cn(
        "journl-chat-chip shadow-none focus-visible:ring-0",
        className,
      )}
      {...props}
    >
      <SelectValue />
    </SelectTrigger>
  );
}

type ComposerReasoningContentProps = Omit<
  ComponentProps<typeof SelectContent>,
  "children"
>;

export function ComposerReasoningContent(props: ComposerReasoningContentProps) {
  const container = useContext(ChatSurfaceContext);
  return (
    <SelectContent container={container ?? undefined} {...props}>
      <SelectGroup>
        {REASONING_MODES.map((reasoning) => (
          <SelectItem key={reasoning} value={reasoning}>
            {REASONING_MODE_LABELS[reasoning]}
          </SelectItem>
        ))}
      </SelectGroup>
    </SelectContent>
  );
}

/** The workspaces that Journl reads, or nothing while there is only one. */
function useSources() {
  const {
    workspace: { activeId, readFrom },
    setReadFrom,
  } = useJournlChat();
  const { list } = useWorkspaces();
  const selected = list.filter(
    (item) => readFrom === "all" || readFrom.includes(item.id),
  );
  const active = list.find((item) => item.id === activeId);
  return list.length > 1
    ? {
        active,
        all: readFrom === "all",
        /** Journl only edits a workspace that it may also read. */
        canEdit: !active || selected.includes(active),
        list,
        selected,
        setReadFrom,
      }
    : undefined;
}

export function ComposerSources({ disabled }: { disabled: boolean }) {
  const sources = useSources();
  const container = useContext(ChatSurfaceContext);
  if (!sources) return null;
  const { active, all, canEdit, list, selected, setReadFrom } = sources;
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
    setReadFrom(ids.length === list.length ? "all" : ids);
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
              setReadFrom(checked ? "all" : active ? [active.id] : [])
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
export function ComposerReadOnlyNote() {
  const sources = useSources();
  if (!sources?.active || sources.canEdit) return null;
  return (
    <p role="status" className="px-1 text-muted-foreground text-xs">
      Journl can’t edit here, because {sources.active.name} isn’t selected.
    </p>
  );
}
