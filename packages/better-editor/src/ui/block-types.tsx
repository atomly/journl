"use client";

import {
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
} from "@acme/ui/dropdown-menu";
import type { EditorState } from "@tiptap/pm/state";
import { Fragment } from "react";
import {
  type BlockEntry,
  blockEntries,
  entryOf,
} from "../engine/block-entries";
import { selectedBlocks } from "../engine/commands";
import { definitionOf } from "../engine/compile";
import { canChangeBlockType } from "../engine/writing";
import { BlockIcon } from "./block-icon";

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

/** The icon and the name of a type of block. */
export function BlockTypeName({ icon, title }: BlockEntry) {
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
