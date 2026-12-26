import { expect, test } from "vitest";
import { z } from "zod/v4";
import { defineBlock } from "./block";
import { definitionFingerprint } from "./fingerprint";

const fingerprint = (due: z.ZodType) =>
  definitionFingerprint([
    defineBlock("task", {
      content: "none",
      fallback: () => ({ text: "" }),
      props: z.strictObject({ due }),
    }),
  ]);

test("a definition with a type that JSON Schema can't express has a fingerprint", () => {
  const types = [
    z.date(),
    z.string().transform((text) => new Date(text)),
    z.custom<Date>((value) => value instanceof Date),
  ];
  for (const type of types)
    expect(fingerprint(type)).not.toBe(fingerprint(z.string().optional()));
});
