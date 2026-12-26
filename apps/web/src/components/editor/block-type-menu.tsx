"use client";

import {
  type BlockEntry,
  blockEntries,
  entryOf,
} from "@acme/better-editor/engine/block-entries";
import {
  selectedBlock,
  selectedBlocks,
} from "@acme/better-editor/engine/commands";
import { definitionOf } from "@acme/better-editor/engine/compile";
import {
  canChangeBlockType,
  changeBlockType,
} from "@acme/better-editor/engine/writing";
import { BlockIcon } from "@acme/better-editor/ui/block-icon";
import {
  EditorToolbarControl,
  restoreEditorFocus,
} from "@acme/better-editor/ui/controls";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import { useEditorEditable } from "@acme/better-editor/ui/use-editor-editable";
import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import { useIsMobile } from "@acme/ui/use-mobile";
import type { Editor } from "@tiptap/core";
import type { EditorState } from "@tiptap/pm/state";
import { ChevronDown } from "lucide-react";
import { Fragment } from "react";

export type BlockTypes = {
  /** The types that every selected block can turn into. */
  choices: readonly BlockEntry[];
  /** The type that they have now, unless they differ. */
  current?: BlockEntry;
};

export function blockTypes(state: EditorState): BlockTypes {
  const definition = definitionOf(state.schema);
  const types = new Set(
    selectedBlocks(state).map(({ node }) => {
      const body = node.firstChild;
      return body && entryOf(definition, body.type.name, body.attrs.props);
    }),
  );
  return {
    choices: blockEntries(definition).filter(({ props, type }) =>
      canChangeBlockType(state, type, props),
    ),
    current: types.size === 1 ? ([...types][0] ?? undefined) : undefined,
  };
}

function BlockTypeName({ icon, title }: BlockEntry) {
  return (
    <>
      {icon && <BlockIcon className="text-muted-foreground" icon={icon} />}
      <span className="min-w-0 truncate">{title}</span>
    </>
  );
}

/**
 * The types of block, in the groups of the `/` menu. Put it inside the content
 * of a menu, such as the toolbar's or "Turn into".
 */
export function BlockTypeItems({
  choices,
  current,
  onChoose,
}: BlockTypes & { onChoose: (choice: BlockEntry) => void }) {
  const groups = [...new Set(choices.map(({ group }) => group))];
  return (
    <DropdownMenuRadioGroup
      value={current?.title ?? ""}
      onValueChange={(title) => {
        const choice = choices.find((choice) => choice.title === title);
        if (choice) onChoose(choice);
      }}
    >
      {groups.map((group, index) => (
        <Fragment key={group}>
          {index > 0 && <DropdownMenuSeparator />}
          <DropdownMenuGroup>
            <DropdownMenuLabel>{group}</DropdownMenuLabel>
            {choices
              .filter((choice) => choice.group === group)
              .map((choice) => (
                <DropdownMenuRadioItem
                  key={choice.title}
                  closeOnClick
                  value={choice.title}
                >
                  <BlockTypeName {...choice} />
                  {choice.shortcut && (
                    // Screen readers would spell this out after every name.
                    <DropdownMenuShortcut
                      aria-hidden
                      className="pl-6 tracking-normal"
                    >
                      {choice.shortcut}
                    </DropdownMenuShortcut>
                  )}
                </DropdownMenuRadioItem>
              ))}
          </DropdownMenuGroup>
        </Fragment>
      ))}
    </DropdownMenuRadioGroup>
  );
}

/** The toolbar's button that shows and changes the type of the selection. */
export function BlockTypeMenu({ editor }: { editor: Editor }) {
  const editable = useEditorEditable(editor);
  const mobile = useIsMobile();
  const selection = useEditorSelector((instance) => {
    if (instance.isDestroyed) return undefined;
    return {
      ...blockTypes(instance.state),
      enabled: Boolean(
        selectedBlock(instance.state)?.node.firstChild?.isTextblock,
      ),
    };
  }, editor);
  const { choices = [], current } = selection ?? {};
  const disabled = !editable || !selection?.enabled || !choices.length;
  return (
    <DropdownMenu modal={false}>
      <EditorToolbarControl
        label="Turn into a different block type"
        disabled={disabled}
      >
        <DropdownMenuTrigger
          render={
            <Button
              aria-label={
                current ? `Block type: ${current.title}` : "Block type"
              }
              className="px-2.5 font-normal"
              disabled={disabled}
              variant="ghost"
              onMouseDown={(event) => event.preventDefault()}
            >
              {current ? <BlockTypeName {...current} /> : "Block"}
              <ChevronDown className="text-muted-foreground" />
            </Button>
          }
        />
      </EditorToolbarControl>
      <DropdownMenuContent
        className="max-h-[min(26rem,var(--available-height))]"
        data-tiptap-controls=""
        data-tiptap-owner={editor.instanceId}
        // Keeps the keyboard of a phone open.
        onFocusCapture={(event) => {
          const from = event.relatedTarget;
          if (mobile && from instanceof HTMLElement && from.isContentEditable)
            from.focus({ preventScroll: true });
        }}
        finalFocus={() => restoreEditorFocus(editor)}
      >
        <BlockTypeItems
          choices={choices}
          current={current}
          onChoose={({ props, type }) => {
            if (editor.isDestroyed || !editor.isEditable) return;
            const tr = changeBlockType(editor.state, type, props);
            if (tr) editor.view.dispatch(tr);
            editor.view.focus();
          }}
        />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
