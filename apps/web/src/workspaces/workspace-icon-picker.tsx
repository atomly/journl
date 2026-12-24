"use client";

import { Field, FieldError, FieldLabel } from "@acme/ui/field";
import { Input } from "@acme/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@acme/ui/toggle-group";
import { useId, useState } from "react";
import {
  workspaceEmoji,
  workspaceEmojiChoices,
  workspaceIcon,
  workspaceIconLabels,
  workspaceIcons,
} from "./identity";
import { WorkspaceIcon } from "./workspace-icon";

function IconChoices({
  choices,
  value,
  onValueChange,
}: {
  choices: readonly string[];
  value: string;
  onValueChange: (icon: string) => void;
}) {
  return (
    <ToggleGroup
      aria-label="Icon"
      className="grid w-full grid-cols-6"
      spacing={1}
      value={[value]}
      onValueChange={([next]) => {
        // Pressing the chosen one again would leave none.
        if (next) onValueChange(next);
      }}
    >
      {choices.map((choice) => {
        const named = workspaceIcon.safeParse(choice);
        return (
          <ToggleGroupItem
            key={choice}
            value={choice}
            aria-label={
              named.success ? workspaceIconLabels[named.data] : choice
            }
            className="h-10 pointer-coarse:h-11 text-muted-foreground aria-pressed:bg-accent aria-pressed:text-accent-foreground"
          >
            <WorkspaceIcon icon={choice} className="size-4.5" />
          </ToggleGroupItem>
        );
      })}
    </ToggleGroup>
  );
}

/** Picks a workspace's icon from the suggestions, or any single emoji. */
export function WorkspaceIconPicker({
  value,
  onValueChange,
  typed,
  onTypedChange,
}: {
  value: string;
  onValueChange: (icon: string) => void;
  /** What is in the emoji field, which may not be an emoji yet. */
  typed: string;
  onTypedChange: (typed: string) => void;
}) {
  const typedId = useId();
  const [initialTab] = useState(() =>
    workspaceIcon.safeParse(value).success ? "icons" : "emoji",
  );
  const invalid = !!typed && !workspaceEmoji.safeParse(typed).success;
  const choose = (icon: string) => {
    onValueChange(icon);
    onTypedChange("");
  };
  return (
    <Tabs defaultValue={initialTab} onValueChange={() => onTypedChange("")}>
      <TabsList className="pointer-coarse:h-11!">
        <TabsTrigger value="icons">Icons</TabsTrigger>
        <TabsTrigger value="emoji">Emoji</TabsTrigger>
      </TabsList>
      <TabsContent value="icons">
        <IconChoices
          choices={workspaceIcons}
          value={value}
          onValueChange={choose}
        />
      </TabsContent>
      <TabsContent value="emoji" className="grid gap-2">
        <IconChoices
          choices={workspaceEmojiChoices}
          value={value}
          onValueChange={choose}
        />
        <Field data-invalid={invalid}>
          <FieldLabel className="sr-only" htmlFor={typedId}>
            Another emoji
          </FieldLabel>
          <Input
            id={typedId}
            autoComplete="off"
            aria-invalid={invalid}
            className="h-10"
            maxLength={48}
            placeholder="Or type another emoji"
            value={typed}
            onChange={(event) => {
              const next = event.target.value.trim();
              onTypedChange(next);
              const emoji = workspaceEmoji.safeParse(next);
              if (emoji.success) onValueChange(emoji.data);
            }}
          />
          {invalid && <FieldError>Enter one emoji.</FieldError>}
        </Field>
      </TabsContent>
    </Tabs>
  );
}
