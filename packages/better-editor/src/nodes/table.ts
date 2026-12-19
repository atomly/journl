import { z } from "zod/v4";
import { defineBlock } from "../spec/block";
import { blockProps, textProps } from "./properties";
export const table = defineBlock("table", {
  content: "table",
  optionalProps: true,
  props: blockProps.table,
});

/** The inline schema varies by consumer. Keep both cell encodings readable. */
export function tableSchemas<T extends z.ZodType>(zInlineContent: T) {
  const object = z.strictObject;
  const zTableCell = object({
    content: zInlineContent.optional(),
    props: object({
      ...textProps,
      colspan: z.number().int().positive().optional(),
      rowspan: z.number().int().positive().optional(),
    }).optional(),
    type: z.literal("tableCell"),
  });
  const zTableContent = object({
    columnWidths: z
      .array(
        z
          .number()
          .nonnegative()
          .nullish()
          .transform((value) => value ?? undefined),
      )
      .optional(),
    headerCols: z.number().int().nonnegative().optional(),
    headerRows: z.number().int().nonnegative().optional(),
    rows: z.array(
      object({
        cells: z.union([z.array(zInlineContent), z.array(zTableCell)]),
      }),
    ),
    type: z.literal("tableContent"),
  });

  return { zTableCell, zTableContent };
}
