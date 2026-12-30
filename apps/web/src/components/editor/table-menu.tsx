"use client";

import { selectedBlock } from "@acme/better-editor/engine/commands";
import type { TableAxis } from "@acme/better-editor/engine/table-actions";
import {
  BlockMenuItem,
  BlockMenuSection,
  BlockMenuSeparator,
  BlockMenuSubmenu,
} from "@acme/better-editor/ui/block-menu";
import { DeleteBlockItem } from "@acme/better-editor/ui/block-menu-items";
import { useEditorSelector } from "@acme/better-editor/ui/editor-root";
import {
  type TableMenuAction,
  tableMenuActions,
} from "@acme/better-editor/ui/table-actions";
import type { Editor } from "@tiptap/core";
import { CellSelection } from "@tiptap/pm/tables";
import { Table } from "lucide-react";

function Action({ action }: { action: TableMenuAction }) {
  return (
    <BlockMenuItem
      disabled={action.disabled}
      hint={action.hint}
      variant={action.label.startsWith("Delete") ? "destructive" : "default"}
      onSelect={action.run}
    >
      {action.label}
    </BlockMenuItem>
  );
}

/** Journl chooses the menu layout. BetterEditor supplies current-state commands. */
export function DocumentTableMenu({
  editor,
  axis,
}: {
  editor: Editor;
  axis?: TableAxis;
}) {
  const selected = useEditorSelector((instance) => {
    const block = selectedBlock(instance.state);
    return {
      body: block?.node.firstChild,
      selection: instance.state.selection,
    };
  }, editor);
  if (selected?.body?.type.name !== "table") return null;
  const actions = tableMenuActions(editor, axis);
  const selection = selected.selection;
  const deletion =
    selection instanceof CellSelection
      ? selection.isRowSelection() && !selection.isColSelection()
        ? actions.find((action) => action.label === "Delete row")
        : selection.isColSelection() && !selection.isRowSelection()
          ? actions.find((action) => action.label === "Delete column")
          : undefined
      : undefined;
  const groups = [
    [
      "Rows",
      (action: TableMenuAction) =>
        /\brow/.test(action.label) && !/header/.test(action.label),
    ],
    [
      "Columns",
      (action: TableMenuAction) =>
        /column/.test(action.label) && !/header/.test(action.label),
    ],
    ["Cells", (action: TableMenuAction) => /cell/.test(action.label)],
    ["Headers", (action: TableMenuAction) => /header/.test(action.label)],
  ] as const;
  return (
    <BlockMenuSection icon={<Table />} label="Table">
      {axis ? (
        actions.map((action) => <Action key={action.label} action={action} />)
      ) : (
        <>
          {deletion && (
            <Action
              action={{
                ...deletion,
                label:
                  deletion.label === "Delete row"
                    ? "Delete selected rows"
                    : "Delete selected columns",
              }}
            />
          )}
          {groups.map(([label, accepts]) => {
            const entries = actions.filter(accepts);
            if (!entries.length) return null;
            return (
              <BlockMenuSubmenu key={label} label={label}>
                {entries.map((action) => (
                  <Action key={action.label} action={action} />
                ))}
              </BlockMenuSubmenu>
            );
          })}
        </>
      )}
      {axis && (
        <>
          <BlockMenuSeparator />
          <DeleteBlockItem />
        </>
      )}
      <BlockMenuSeparator />
    </BlockMenuSection>
  );
}
