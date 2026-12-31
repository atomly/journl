"use client";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { Brain, ChevronDown } from "lucide-react";
import { useContext, useSyncExternalStore } from "react";
import { type ChatModel, zChatModel } from "~/ai/chat-models";
import type { JournlReasoning } from "~/ai/mastra/agents/journl-agent-reasoning";
import { useChatActions } from "~/components/chat/chat-presentation";
import { useJournlAgent } from "~/hooks/use-journl-agent";
import { useJournlChat } from "~/hooks/use-journl-chat";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { ChatSurfaceContext } from "./chat-surface";
import { ReadFrom, ReadOnlyNote } from "./read-from";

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

function useSources() {
  const {
    workspace: { activeId, readFrom },
    setReadFrom,
  } = useJournlChat();
  const { list } = useWorkspaces();
  return { setReadFrom, sources: { activeId, list, readFrom } };
}

export function ComposerSources({ disabled }: { disabled: boolean }) {
  const { setReadFrom, sources } = useSources();
  return <ReadFrom {...sources} disabled={disabled} onChange={setReadFrom} />;
}

export function ComposerReadOnlyNote() {
  return <ReadOnlyNote {...useSources().sources} />;
}
