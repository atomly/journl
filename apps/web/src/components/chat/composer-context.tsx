"use client";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Brain, ChevronDown, Layers } from "lucide-react";
import { useContext, useSyncExternalStore } from "react";
import { type ChatModel, zChatModel } from "~/ai/chat-models";
import type { JournlReasoning } from "~/ai/mastra/agents/journl-agent-reasoning";
import { useChatActions } from "~/components/chat/chat-presentation";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useJournlChat } from "~/hooks/use-journl-chat";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";
import { ChatSurfaceContext } from "./chat-surface";

const MODEL_LABELS = {
  "openai/gpt-5-mini": "GPT-5 Mini",
  "openai/gpt-6-luna": "GPT-6 Luna",
} satisfies Record<ChatModel, string>;

const REASONING_MODES = ["instant", "thinking"] satisfies JournlReasoning[];

const REASONING_MODE_LABELS = {
  instant: "Instant",
  thinking: "Thinking",
} satisfies Record<JournlReasoning, string>;

/** Choose the model that answers and writes, and whether it thinks first. */
export function ComposerModel() {
  const { getModel, getReasoning, setModel, setReasoning, subscribe } =
    useJournlAgent();
  const model = useSyncExternalStore(subscribe, getModel, getModel);
  const reasoning = useSyncExternalStore(subscribe, getReasoning, getReasoning);
  const { exceeded } = useChatActions();
  const container = useContext(ChatSurfaceContext);
  const label = MODEL_LABELS[model];
  const thinking = reasoning === "thinking";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        disabled={Boolean(exceeded)}
        aria-label={`Model: ${label}${thinking ? ", thinking" : ""}`}
        className="journl-chat-chip shrink-0"
      >
        {thinking && <Brain aria-hidden />}
        <span className="whitespace-nowrap">{label}</span>
        <ChevronDown aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="top"
        align="start"
        container={container ?? undefined}
        className="w-62 rounded-xl"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>Model</DropdownMenuLabel>
          <DropdownMenuRadioGroup value={model} onValueChange={setModel}>
            {zChatModel.options.map((option) => (
              <DropdownMenuRadioItem key={option} value={option} closeOnClick>
                {MODEL_LABELS[option]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Answer</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={reasoning}
            onValueChange={setReasoning}
          >
            {REASONING_MODES.map((mode) => (
              <DropdownMenuRadioItem key={mode} value={mode} closeOnClick>
                {REASONING_MODE_LABELS[mode]}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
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
