import { z } from "zod/v4";

const object = z.strictObject;
const alignment = z.enum(["left", "center", "right", "justify"]);
export const colors = {
  backgroundColor: z.string().optional(),
  textColor: z.string().optional(),
};
export const textProps = { ...colors, textAlignment: alignment.optional() };

const media = {
  backgroundColor: z.string().optional(),
  caption: z.string().optional(),
  name: z.string().optional(),
  url: z.string().optional(),
};
const visualMedia = {
  ...media,
  previewWidth: z.number().optional(),
  showPreview: z.boolean().optional(),
  textAlignment: alignment.optional(),
};
export const blockProps = {
  audio: object({ ...media, showPreview: z.boolean().optional() }),
  bulletListItem: object(textProps),
  checkListItem: object({
    ...textProps,
    checked: z.boolean().optional(),
  }),
  codeBlock: object({ language: z.string().optional() }),
  divider: object({}),
  file: object(media),
  heading: object({
    ...textProps,
    isToggleable: z.boolean().optional(),
    level: z
      .union([
        z.literal(1),
        z.literal(2),
        z.literal(3),
        z.literal(4),
        z.literal(5),
        z.literal(6),
      ])
      .optional(),
  }),
  image: object(visualMedia),
  numberedListItem: object({
    ...textProps,
    restart: z
      .boolean()
      .optional()
      .describe(
        "Apply start here even when the preceding sibling is numbered.",
      ),
    start: z
      .number()
      .optional()
      .describe("Starting ordinal of a numbered run, defaulting to 1."),
  }),
  paragraph: object(textProps),
  quote: object(colors),
  table: object({ textColor: z.string().optional() }),
  toggleListItem: object(textProps),
  video: object(visualMedia),
};
