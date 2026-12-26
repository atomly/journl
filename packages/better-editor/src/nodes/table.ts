import { defineBlock } from "../spec/block";
import { grid } from "./icons";
import { blockProps } from "./properties";

export const table = defineBlock("table", {
  content: "table",
  markdown: {
    read(node, { inline }) {
      if (node.type !== "table") return;
      const width = Math.max(
        ...node.children.map((row) => row.children.length),
      );
      return {
        content: {
          headerRows: 1,
          rows: node.children.map(({ children }) => ({
            cells: Array.from({ length: width }, (_, index) => ({
              content: inline(children[index]?.children ?? []),
              type: "tableCell",
            })),
          })),
          type: "tableContent",
        },
        type: "table",
      };
    },
  },
  menu: [
    {
      group: "Structure",
      icon: grid,
      keywords: ["grid", "rows", "columns"],
      title: "Table",
    },
  ],
  optionalProps: true,
  props: blockProps.table,
});
