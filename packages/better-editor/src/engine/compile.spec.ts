import { expect, test } from "vitest";
import { compose } from "../spec/compose";
import { defineMark } from "../spec/mark";
import { comments, handbook } from "../testing/handbook";
import { compileSchema, definitionOf } from "./compile";

test("each schema carries its own definition and excludes unselected content", () => {
  const schema = compileSchema(handbook);
  expect(definitionOf(schema)).toBe(handbook);
  expect(schema.nodes.callout?.isTextblock).toBe(true);
  expect(schema.nodes.mention?.isInline).toBe(true);
  expect(schema.nodes.mention?.isAtom).toBe(true);
  expect(schema.nodes.table).toBeUndefined();
  expect(Object.keys(schema.marks)).toEqual(["bold"]);
  expect(compileSchema(comments).nodes.callout).toBeUndefined();
  expect(() =>
    compileSchema(compose(comments[0], defineMark("bold", "string"))),
  ).toThrow(/Incompatible/);
});

test("the table serializer cannot receive a custom text block named table", () => {
  expect(() =>
    compileSchema(
      compose(...comments, { ...comments[0], default: false, name: "table" }),
    ),
  ).toThrow(/table schema/);
});

test("a built-in block must hold what its definition says", () => {
  const block = { ...comments[0], default: false };
  expect(() =>
    compileSchema(
      compose(...comments, { ...block, content: "none", name: "heading" }),
    ),
  ).toThrow(/Incompatible/);
  expect(() =>
    compileSchema(compose(...comments, { ...block, name: "codeBlock" })),
  ).toThrow(/Incompatible/);
  expect(() =>
    compileSchema(compose(...comments, { ...block, name: "divider" })),
  ).toThrow(/Incompatible/);
});
