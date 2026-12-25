"use client";

import { Button } from "@acme/ui/button";
import {
  Combobox,
  ComboboxCell,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxList,
  ComboboxRow,
} from "@acme/ui/combobox";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";
import { Trash2 } from "lucide-react";
import { memo, type Ref, useEffect, useMemo, useRef, useState } from "react";
import { ResponsivePanel } from "~/components/responsive-panel";
import { iconLabel, isIconName, workspaceIcons } from "./icon-names";
import { WorkspaceIcon } from "./workspace-icon";

type Choice = {
  icon: string;
  label: string;
  /** Other words that find it. */
  words: string;
};

const COLUMNS = 7;
/** Rows drawn at first, and again near the end. All at once is slow to type in. */
const ROWS_AT_ONCE = 20;
const DEFAULT_ICON = "House";

const icons: readonly Choice[] = workspaceIcons.map(([icon, words]) => ({
  icon,
  label: iconLabel(icon),
  words,
}));

function search(choices: readonly Choice[], query: string) {
  const text = query.trim().toLowerCase();
  if (!text) return choices;
  return choices.filter(
    ({ label, words }) =>
      label.toLowerCase().includes(text) ||
      words.split(" ").some((word) => word.startsWith(text)),
  );
}

function inRows(choices: readonly Choice[]) {
  return Array.from({ length: Math.ceil(choices.length / COLUMNS) }, (_, row) =>
    choices.slice(row * COLUMNS, (row + 1) * COLUMNS),
  );
}

/** Kept as it is while more rows come after it. */
const ChoiceRow = memo(function ChoiceRow({ row }: { row: readonly Choice[] }) {
  return (
    <ComboboxRow className="grid grid-cols-7">
      {row.map((choice) => (
        <ComboboxCell
          key={choice.icon}
          aria-label={choice.label}
          className="h-10 pointer-coarse:h-12 pointer-coarse:text-[1.625rem] text-[1.375rem]"
          title={choice.label}
          value={choice}
        >
          {isIconName(choice.icon) ? (
            <WorkspaceIcon
              icon={choice.icon}
              className="pointer-coarse:size-5.5 size-4.75"
            />
          ) : (
            choice.icon
          )}
        </ComboboxCell>
      ))}
    </ComboboxRow>
  );
});

/** A field to search in, over a grid that the arrow keys move through. */
function ChoiceGrid({
  choices,
  inputRef,
  kind,
  onChoose,
  value,
}: {
  choices: readonly Choice[];
  inputRef: Ref<HTMLInputElement>;
  kind: "emoji" | "icons";
  onChoose: (icon: string) => void;
  value: string;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(ROWS_AT_ONCE);
  const found = useMemo(() => search(choices, query), [choices, query]);
  const rows = useMemo(() => inRows(found), [found]);
  return (
    <Combobox
      autoHighlight
      filteredItems={found}
      grid
      inline
      inputValue={query}
      items={choices}
      onInputValueChange={(text, { reason }) => {
        // Choosing something would put its name in the field.
        if (reason !== "input-change") return;
        setQuery(text);
        setShown(ROWS_AT_ONCE);
      }}
      onValueChange={(choice) => choice && onChoose(choice.icon)}
      open
      value={choices.find(({ icon }) => icon === value) ?? null}
    >
      <ComboboxInput
        ref={inputRef}
        aria-label={`Search ${kind}`}
        className="mx-3 mb-2 h-9 pointer-coarse:h-11 shrink-0"
        placeholder={`Search ${kind}`}
        showTrigger={false}
      />
      <ComboboxEmpty className="flex py-8 empty:p-0">
        Nothing for “{query.trim()}”.
      </ComboboxEmpty>
      <ComboboxList
        aria-label={kind === "emoji" ? "Emoji" : "Icons"}
        className="max-h-none min-h-0 flex-1 px-2 pb-2.5"
        onScroll={({ currentTarget: list }) => {
          const below = list.scrollHeight - list.scrollTop - list.clientHeight;
          if (below < list.clientHeight && shown < rows.length)
            setShown(shown + ROWS_AT_ONCE);
        }}
      >
        {rows.slice(0, shown).map((row) => (
          <ChoiceRow key={row[0]?.icon} row={row} />
        ))}
      </ComboboxList>
    </Combobox>
  );
}

function EmojiGrid(
  props: Omit<Parameters<typeof ChoiceGrid>[0], "choices" | "kind">,
) {
  const [emoji, setEmoji] = useState<readonly Choice[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    import("./emoji").then(
      (loaded) => setEmoji(loaded.emoji),
      () => setFailed(true),
    );
  }, []);
  if (emoji) return <ChoiceGrid {...props} choices={emoji} kind="emoji" />;
  return (
    <p role="status" className="px-3.5 py-8 text-center text-muted-foreground">
      {failed ? "Couldn’t load the emoji. Check your connection." : "Loading…"}
    </p>
  );
}

/** Shows a workspace's icon, and opens a panel to choose another. */
export function WorkspaceIconPicker({
  value,
  onValueChange,
}: {
  value: string;
  onValueChange: (icon: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const choose = (icon: string) => {
    onValueChange(icon);
    setOpen(false);
  };
  return (
    <ResponsivePanel
      align="start"
      className="w-77"
      // Without enough room it gets shorter, so it never covers the name.
      collisionAvoidance={{ fallbackAxisSide: "none", side: "none" }}
      initialFocus={input}
      onOpenChange={setOpen}
      open={open}
      sideOffset={8}
      title="Choose an icon"
      trigger={
        <Button
          variant="secondary"
          aria-label="Change icon"
          className="pointer-coarse:size-11 size-10 shrink-0 rounded-sm border-dashed hover:border-muted-foreground aria-expanded:border-muted-foreground"
        >
          <WorkspaceIcon icon={value} className="size-4.5" />
        </Button>
      }
    >
      <Tabs
        className="h-100 pointer-coarse:h-105 min-h-0 gap-0"
        defaultValue={isIconName(value) ? "icons" : "emoji"}
      >
        <div className="grid shrink-0 grid-cols-[1fr_auto_1fr] items-center px-2.5 pt-2.5 pb-2">
          <TabsList className="col-start-2 pointer-coarse:h-11!">
            <TabsTrigger value="emoji" className="px-3">
              Emoji
            </TabsTrigger>
            <TabsTrigger value="icons" className="px-3">
              Icons
            </TabsTrigger>
          </TabsList>
          <Button
            variant="ghost"
            size="icon-lg"
            aria-label="Remove icon"
            className="pointer-coarse:size-11 justify-self-end text-muted-foreground"
            disabled={value === DEFAULT_ICON}
            onClick={() => choose(DEFAULT_ICON)}
            title="Remove icon"
          >
            <Trash2 aria-hidden />
          </Button>
        </div>
        <TabsContent value="emoji" className="flex min-h-0 flex-col">
          <EmojiGrid inputRef={input} onChoose={choose} value={value} />
        </TabsContent>
        <TabsContent value="icons" className="flex min-h-0 flex-col">
          <ChoiceGrid
            choices={icons}
            inputRef={input}
            kind="icons"
            onChoose={choose}
            value={value}
          />
        </TabsContent>
      </Tabs>
    </ResponsivePanel>
  );
}
