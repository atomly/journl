import { z } from "zod/v4";

/** Which note, block or website a reference points to. */
export const zReferenceProps = z.strictObject({
  blockId: z.string(),
  documentId: z.string(),
  label: z.string().max(255),
  resolutionToken: z.string().default(""),
  targetKind: z.enum(["document", "external"]),
  url: z.string().max(2048),
  version: z.literal(1),
});
export const zEmbedProps = zReferenceProps.refine(
  (p) => p.targetKind === "document",
  "Only documents can be embedded",
);
export type ReferenceProps = z.infer<typeof zReferenceProps>;
