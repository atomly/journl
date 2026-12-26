import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { columnResizing, TableMap, tableEditing } from "@tiptap/pm/tables";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export const TABLE_MIN_COLUMN_WIDTH = 35;
export const TABLE_DEFAULT_COLUMN_WIDTH = 120;

const TABLE_ROLES: Record<string, string> = {
  table: "table",
  tableCell: "cell",
  tableRow: "row",
};

export const tableHeadersKey = new PluginKey<DecorationSet>(
  "better-editor-table-headers",
);

function tableHeaders(doc: Node) {
  const decorations: Decoration[] = [];
  doc.descendants((table, pos) => {
    if (table.type.name !== "table") return;
    if (!table.attrs.headerRows && !table.attrs.headerCols) return false;
    const map = TableMap.get(table);
    for (const offset of new Set(map.map)) {
      const cell = table.nodeAt(offset);
      if (!cell) continue;
      const rect = map.findCell(offset);
      const columnHeader = rect.top < (table.attrs.headerRows ?? 0);
      const rowHeader = rect.left < (table.attrs.headerCols ?? 0);
      if (columnHeader || rowHeader)
        decorations.push(
          Decoration.node(pos + 1 + offset, pos + 1 + offset + cell.nodeSize, {
            "aria-colindex": String(rect.left + 1),
            "aria-rowindex": String(rect.top + 1),
            "data-header-cell": "true",
            role: columnHeader ? "columnheader" : "rowheader",
          }),
        );
    }
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/** ProseMirror table editing and resizing.
 * Only the frontend schema knows the library's cell attributes/paragraphs. */
export function tableExtension() {
  return Extension.create({
    addProseMirrorPlugins: () => [
      new Plugin<DecorationSet>({
        key: tableHeadersKey,
        props: { decorations: (state) => tableHeadersKey.getState(state) },
        state: {
          apply: (tr, previous) =>
            tr.docChanged ? tableHeaders(tr.doc) : previous,
          init: (_, state) => tableHeaders(state.doc),
        },
      }),
      columnResizing({
        cellMinWidth: TABLE_MIN_COLUMN_WIDTH,
        defaultCellMinWidth: TABLE_DEFAULT_COLUMN_WIDTH,
        View: null,
      }),
      tableEditing(),
    ],
    extendNodeSchema(extension) {
      return {
        tableRole: TABLE_ROLES[extension.name],
      };
    },
    name: "better-editor-tables",
  });
}
