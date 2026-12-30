"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
} from "@acme/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@acme/ui/tabs";
import type { EditorState } from "@tiptap/pm/state";
import { cn } from "cn";
import {
  ArrowDown,
  ArrowUp,
  Copy,
  IndentDecrease,
  IndentIncrease,
  Palette,
  Redo2,
  Repeat2,
  Trash2,
  Undo2,
} from "lucide-react";
import type { BlockEntry } from "../engine/block-entries";
import {
  canIndentBlock,
  duplicateSelectedBlock,
  indentBlock,
  selectedBlock,
  selectedBlocks,
} from "../engine/commands";
import { createEditorId } from "../engine/id";
import {
  canSetBlockProperties,
  changeBlockType,
  moveSelectedBlock,
  removeSelectedBlock,
  setBlockProperties,
} from "../engine/writing";
import {
  type ColorKind,
  colorKinds,
  colorSample,
  editorColors,
} from "./block-colors";
import { BlockIcon } from "./block-icon";
import {
  BarGroup,
  BlockMenuItem,
  BlockMenuSubmenu,
  useBlockBar,
  useBlockCommand,
  useBlockMenuState,
  useBlockMenuTarget,
} from "./block-menu";
import { BlockTypeItems, blockTypes } from "./block-types";
import { useEditorSelector } from "./editor-root";
import { useEditorEditable } from "./use-editor-editable";

const several = (state: EditorState) => selectedBlocks(state).length > 1;

/** Moves the blocks above the one before them. */
export function MoveBlockUpItem() {
  const run = useBlockCommand();
  const plural = useBlockMenuState(several);
  const first = useBlockMenuState(
    (state) => selectedBlocks(state)[0]?.index === 0,
  );
  return (
    <BlockMenuItem
      disabled={first}
      hint="Move up"
      icon={<ArrowUp />}
      short="Move up"
      shortcut="Mod-Shift-ArrowUp"
      onSelect={() => run((state) => moveSelectedBlock(state, -1))}
    >
      {plural ? "Move blocks up" : "Move block up"}
    </BlockMenuItem>
  );
}

/** Moves the blocks below the one after them. */
export function MoveBlockDownItem() {
  const run = useBlockCommand();
  const plural = useBlockMenuState(several);
  const last = useBlockMenuState((state) => {
    const block = selectedBlocks(state).at(-1);
    return block && block.index === block.siblings.childCount - 1;
  });
  return (
    <BlockMenuItem
      disabled={last}
      hint="Move down"
      icon={<ArrowDown />}
      short="Move down"
      shortcut="Mod-Shift-ArrowDown"
      onSelect={() => run((state) => moveSelectedBlock(state, 1))}
    >
      {plural ? "Move blocks down" : "Move block down"}
    </BlockMenuItem>
  );
}

/** Moves the blocks into the one before them. */
export function IndentBlockItem() {
  const run = useBlockCommand();
  const can = useBlockMenuState((state) => canIndentBlock(state));
  return (
    <BlockMenuItem
      disabled={!can}
      hint="Indent"
      icon={<IndentIncrease />}
      shortcut="Tab"
      onSelect={() => run((state) => indentBlock(state))}
    >
      Indent
    </BlockMenuItem>
  );
}

/** Moves the blocks out of the one around them. */
export function OutdentBlockItem() {
  const run = useBlockCommand();
  const can = useBlockMenuState((state) => canIndentBlock(state, true));
  return (
    <BlockMenuItem
      disabled={!can}
      hint="Outdent"
      icon={<IndentDecrease />}
      shortcut="Shift-Tab"
      onSelect={() => run((state) => indentBlock(state, true))}
    >
      Outdent
    </BlockMenuItem>
  );
}

/** Copies the blocks below themselves. */
export function DuplicateBlockItem() {
  const run = useBlockCommand();
  const plural = useBlockMenuState(several);
  return (
    <BlockMenuItem
      hint="Duplicate"
      icon={<Copy />}
      short="Duplicate"
      shortcut="Mod-d"
      onSelect={() =>
        run((state) => duplicateSelectedBlock(state, () => createEditorId()))
      }
    >
      {plural ? "Duplicate blocks" : "Duplicate block"}
    </BlockMenuItem>
  );
}

/** Deletes the blocks with everything in them. */
export function DeleteBlockItem() {
  const run = useBlockCommand();
  const plural = useBlockMenuState(several);
  const table = useBlockMenuState(
    (state) => selectedBlock(state)?.node.firstChild?.type.name === "table",
  );
  return (
    <BlockMenuItem
      closes
      hint={plural ? "Delete blocks and children" : "Delete block and children"}
      icon={<Trash2 />}
      short="Delete"
      variant="destructive"
      onSelect={() =>
        run((state) => removeSelectedBlock(state, () => createEditorId()))
      }
    >
      {plural ? "Delete blocks" : table ? "Delete table" : "Delete block"}
    </BlockMenuItem>
  );
}

/** The types that the blocks can turn into, in the groups of the `/` menu. */
export function TurnIntoSubmenu() {
  const run = useBlockCommand();
  const types = useBlockMenuState(blockTypes);
  const bar = useBlockBar();
  const choose = ({ props, type }: BlockEntry) =>
    run((state) => changeBlockType(state, type, props));
  return (
    <BlockMenuSubmenu
      disabled={!types?.choices.length}
      icon={<Repeat2 />}
      label="Turn into"
    >
      {types && !bar && <BlockTypeItems {...types} onChoose={choose} />}
      {types &&
        bar &&
        [...new Set(types.choices.map(({ group }) => group))].map((group) => (
          <BarGroup key={group} label={group}>
            {types.choices
              .filter((choice) => choice.group === group)
              .map((choice) => (
                <BlockMenuItem
                  key={choice.title}
                  current={choice.title === types.current?.title}
                  hint={choice.title}
                  icon={
                    choice.icon && (
                      <BlockIcon
                        className="text-muted-foreground"
                        icon={choice.icon}
                      />
                    )
                  }
                  onSelect={() => choose(choice)}
                >
                  {choice.title}
                </BlockMenuItem>
              ))}
          </BarGroup>
        ))}
    </BlockMenuSubmenu>
  );
}

/** The one color that all the blocks have, or nothing if they differ. */
function colorOf(state: EditorState, name: ColorKind) {
  const colors = new Set(
    selectedBlocks(state).map(
      ({ node }) => node.firstChild?.attrs.props?.[name] ?? "default",
    ),
  );
  return colors.size === 1 ? [...colors][0] : undefined;
}

/** The color of the text of the blocks, and the one behind it. */
export function ColorSubmenu() {
  const run = useBlockCommand();
  const bar = useBlockBar();
  const kinds =
    useBlockMenuState((state) =>
      colorKinds
        .filter(({ name }) => canSetBlockProperties(state, { [name]: "red" }))
        .map((kind) => ({ ...kind, current: colorOf(state, kind.name) })),
    ) ?? [];
  const choose = (name: ColorKind, color: string) =>
    run((state) =>
      setBlockProperties(state, {
        [name]: color === "default" ? undefined : color,
      }),
    );
  if (bar)
    return (
      // Its parts are drawn in different places of the bar.
      <Tabs className="contents" defaultValue="textColor">
        <BlockMenuSubmenu
          aside={
            <TabsList className="ml-auto h-9">
              {kinds.map(({ name, shortLabel }) => (
                <TabsTrigger key={name} className="px-3.5" value={name}>
                  {shortLabel}
                </TabsTrigger>
              ))}
            </TabsList>
          }
          disabled={!kinds.length}
          icon={<Palette />}
          label="Color"
          untinted
        >
          {kinds.map(({ current, name, shortLabel }) => (
            <TabsContent
              key={name}
              className="grid grid-cols-5 gap-1.5 pt-1"
              value={name}
            >
              {editorColors.map((color) => (
                <BarSwatch
                  key={color}
                  color={color}
                  current={color === current}
                  kind={name}
                  label={`${shortLabel} ${color}`}
                  onClick={() => {
                    choose(name, color);
                    bar.follow();
                  }}
                />
              ))}
            </TabsContent>
          ))}
        </BlockMenuSubmenu>
      </Tabs>
    );
  return (
    <BlockMenuSubmenu disabled={!kinds.length} label="Color">
      {kinds.map(({ label, name, shortLabel }) => (
        <DropdownMenuGroup key={name}>
          <DropdownMenuLabel>{label}</DropdownMenuLabel>
          {editorColors.map((color) => (
            <DropdownMenuItem
              key={color}
              aria-label={`${shortLabel} ${color}`}
              className="capitalize"
              onClick={() => choose(name, color)}
            >
              <span
                aria-hidden
                className="flex size-5 items-center justify-center rounded border text-xs"
                style={colorSample(name, color)}
              >
                A
              </span>
              {color}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      ))}
    </BlockMenuSubmenu>
  );
}

function BarSwatch({
  color,
  current,
  kind,
  label,
  onClick,
}: {
  color: string;
  current: boolean;
  kind: ColorKind;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      aria-label={label}
      aria-pressed={current}
      className={cn(
        "rounded-sm border-border px-0 font-semibold text-base",
        current && "border-transparent ring-2 ring-ring",
      )}
      style={colorSample(kind, color)}
      variant="ghost"
      onClick={onClick}
    >
      A
    </Button>
  );
}

/** Takes back the last change. The bar of a phone has a button of its own. */
export function UndoItem() {
  return <HistoryItem command="undo" />;
}

/** Makes the change again that was taken back. The bar of a phone has none. */
export function RedoItem() {
  return <HistoryItem command="redo" />;
}

const history = {
  redo: { icon: <Redo2 />, label: "Redo", shortcut: "Mod-Shift-z" },
  undo: { icon: <Undo2 />, label: "Undo", shortcut: "Mod-z" },
};

function HistoryItem({ command }: { command: "redo" | "undo" }) {
  const { editor } = useBlockMenuTarget();
  const editable = useEditorEditable(editor);
  const can = useEditorSelector(
    (instance) => instance.can()[command](),
    editor,
  );
  const { icon, label, shortcut } = history[command];
  if (useBlockBar()) return null;
  return (
    <BlockMenuItem
      disabled={!editable || !can}
      hint={label}
      shortcut={shortcut}
      onSelect={() => {
        editor.commands[command]();
      }}
    >
      {icon}
      {label}
    </BlockMenuItem>
  );
}
