import { z } from "zod/v4";

const object = z.strictObject;
export const alignment = z.enum(["left", "center", "right", "justify"]);
export const colors = {
  backgroundColor: z.string().optional(),
  textColor: z.string().optional(),
};
export const textProps = { ...colors, textAlignment: alignment.optional() };

/** Unformatted code accepts strings and arrays of unmarked text. */
export const plainText = z.union([
  z.string(),
  z.array(
    z.union([
      z.string(),
      object({
        styles: z.record(z.string(), z.never()).default({}),
        text: z.string(),
        type: z.literal("text"),
      }),
    ]),
  ),
]);

/**
 * Build the cell and table validators with the caller's inline vocabulary.
 * A row contains either bare inline content or cells with formatting and spans.
 * Reuse the same inline validator as paragraphs so a table cannot introduce
 * an unsupported atom. Widths pass through JSON as nullable array entries.
 *
 * @example
 * const { zTableContent } = tableSchemas(z.string());
 * zTableContent.parse({ type: "tableContent", rows: [{ cells: ["Text"] }] });
 */
export function tableSchemas<T extends z.ZodType>(zInlineContent: T) {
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
