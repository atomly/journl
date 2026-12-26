import type { StandardSchemaV1 } from "@standard-schema/spec";
import { expect, expectTypeOf, test } from "vitest";
import { z } from "zod/v4";
import { handbook } from "../testing/handbook";
import { defineBlock } from "./block";
import { compose } from "./compose";
import { documentSchemas } from "./schemas";
import type { BlockOf } from "./types";

const { block, data, operation, parseBlock } = documentSchemas(handbook);

test("a stored block may only hold what its definition allows", () => {
  const callout = {
    children: [{ content: "Inside", id: "b", type: "paragraph" }],
    content: [
      { styles: { bold: true }, text: "Ask ", type: "text" },
      { props: { label: "Ada", userId: "1" }, type: "mention" },
    ],
    id: "a",
    props: { tone: "danger" },
    type: "callout",
  };
  expect(block.parse(callout)).toEqual(callout);
  expectTypeOf(parseBlock(callout)).toEqualTypeOf<BlockOf<typeof handbook>>();

  const refused = [
    { ...callout, type: "table" },
    { ...callout, props: { tone: "loud" } },
    { ...callout, color: "red" },
    { ...callout, id: "" },
    { ...callout, children: [{ id: "b", type: "heading" }] },
    {
      ...callout,
      content: [{ styles: { italic: true }, text: "", type: "text" }],
    },
    { ...callout, content: [{ content: "", href: "/", type: "link" }] },
  ];
  for (const value of refused) {
    expect(block.safeParse(value).success, JSON.stringify(value)).toBe(false);
    expect(() => parseBlock(value)).toThrow();
  }
});

test("missing props get the default of the block", () => {
  expect(parseBlock({ id: "a", props: {}, type: "callout" })).toEqual({
    id: "a",
    props: { tone: "note" },
    type: "callout",
  });
  expect(parseBlock({ id: "a", type: "paragraph" })).toEqual({
    id: "a",
    type: "paragraph",
  });
  expect(data.safeParse({ type: "callout" }).success).toBe(false);
});

test("an edit may only insert and update blocks of the definition", () => {
  const at = { afterId: null, parentId: null };
  const edit = (type: string) => [
    { ...at, block: { id: "a", props: {}, type }, type: "insert" },
    { data: { props: {}, type }, id: "a", type: "update" },
  ];
  for (const value of edit("callout"))
    expect(operation.safeParse(value).success).toBe(true);
  for (const value of edit("table"))
    expect(operation.safeParse(value).success).toBe(false);
  expect(operation.safeParse({ ...at, id: "a", type: "move" }).success).toBe(
    true,
  );
});

test("the schema for a model names each block and its props", () => {
  expect(
    z.toJSONSchema(data, { io: "input", unrepresentable: "any" }),
  ).toMatchObject({
    oneOf: [
      { properties: { type: { const: "paragraph" } } },
      {
        properties: {
          props: {
            properties: { tone: { enum: ["note", "warning", "danger"] } },
          },
          type: { const: "callout" },
        },
      },
    ],
  });
});

test("a block can check its props without Zod", () => {
  const props: StandardSchemaV1<unknown, { size: number }> = {
    "~standard": {
      validate: (value) =>
        value && typeof value === "object" && "size" in value
          ? { value: { size: Number(value.size) } }
          : { issues: [{ message: "No size" }] },
      vendor: "test",
      version: 1,
    },
  };
  const schemas = documentSchemas(
    compose(
      defineBlock("box", {
        content: "none",
        default: true,
        fallback: () => ({ text: "Box" }),
        props,
      }),
    ),
  );
  expect(schemas.data.parse({ props: { size: "2" }, type: "box" })).toEqual({
    props: { size: 2 },
    type: "box",
  });
  expect(schemas.data.safeParse({ props: {}, type: "box" }).success).toBe(
    false,
  );
});
