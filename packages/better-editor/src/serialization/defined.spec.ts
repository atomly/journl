import { defineBlock } from "@acme/better-editor/spec/block";
import { compose } from "@acme/better-editor/spec/compose";
import { expect, test } from "vitest";
import { z } from "zod/v4";
import { comments, handbook } from "../testing/handbook";
import { clipboardText } from "./clipboard";
import { interchange } from "./interchange";
import {
  createDocumentReader,
  fromTiptapDocument,
  toTiptapDocument,
} from "./tiptap";

test("custom blocks and atoms survive both directions without a UI", () => {
  const blocks = [
    {
      content: [
        { props: { label: "Ada", userId: "a" }, type: "mention" as const },
      ],
      id: "a",
      props: { tone: "warning" as const },
      type: "callout" as const,
    },
  ];
  const doc = toTiptapDocument(handbook, blocks);
  expect(fromTiptapDocument(handbook, doc)).toEqual(blocks);
  const read = createDocumentReader(handbook);
  const first = read(doc)[0];
  expect(read(doc)[0]).toBe(first);
  expect(() => fromTiptapDocument(comments, doc)).toThrow(/mismatch/);
});

test("mention fallbacks escape labels and require no browser", () => {
  const blocks = [
    {
      content: [
        { props: { label: "<b>[A]", userId: "a" }, type: "mention" as const },
      ],
      id: "a",
      type: "paragraph" as const,
    },
  ];
  expect(interchange(handbook).html(blocks)).toBe("<p>@&lt;b&gt;[A]</p>");
  const doc = toTiptapDocument(handbook, blocks);
  expect(clipboardText(doc.content)).toBe("@\\<b\\>\\[A\\]");
  expect(clipboardText(doc.slice(2, 3).content)).toBe("@<b>[A]");
});

test("a custom plain text block exports its own HTML without a paragraph wrapper", () => {
  const snippet = defineBlock("snippet", {
    content: "text",
    props: z.strictObject({}),
  });
  const format = interchange(compose(...handbook, snippet));
  expect(
    format.html([{ content: "x < y", id: "code", props: {}, type: "snippet" }]),
  ).toBe("<pre><code>x &lt; y</code></pre>");
});
