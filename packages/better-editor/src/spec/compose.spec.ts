import type { StandardSchemaV1 } from "@standard-schema/spec";
import { expect, expectTypeOf, test } from "vitest";
import { z } from "zod/v4";
import { callout, type comments, handbook, mention } from "../testing/handbook";
import { compose, defaultBlock } from "./compose";
import { defineMark } from "./mark";
import type { BlockOf, OperationOf } from "./types";
import { ContentError, validateProps } from "./validate";

test("the output type and legal operations follow the selected nodes", () => {
  type Block = BlockOf<typeof handbook>;
  expectTypeOf<Extract<Block, { type: "callout" }>["props"]>().toEqualTypeOf<{
    tone: "note" | "warning" | "danger";
  }>();
  expectTypeOf<BlockOf<typeof comments>["type"]>().toEqualTypeOf<"paragraph">();
  expectTypeOf<
    Extract<OperationOf<typeof comments>, { type: "insert" }>["block"]
  >().toEqualTypeOf<BlockOf<typeof comments>>();
  expect(validateProps(callout.props, {})).toEqual({ tone: "note" });
  expect(defaultBlock(handbook).name).toBe("paragraph");
  expect(() => defaultBlock(compose(mention))).toThrow(/default/);
  expect(() => compose(...handbook, mention)).toThrow(/duplicate/);
  expect(() => compose(defineMark("link", "boolean"))).toThrow(/link/);
});
test("diagnostics retain the original input", () => {
  const input = { tone: "other" };
  try {
    validateProps(callout.props, input, "callout[1]");
    expect.fail("Invalid tone");
  } catch (error) {
    if (!(error instanceof ContentError)) throw error;
    input.tone = "note";
    expect(error.original).toEqual({ tone: "other" });
    expect(error.location).toBe("callout[1]");
    expect(error.issues[0]?.path).toEqual(["tone"]);
  }
});
test.each([true, false])(
  "async validators fail immediately, rejection %s",
  async (reject) => {
    const schema: StandardSchemaV1 = {
      "~standard": {
        async validate() {
          if (reject) throw new Error("late");
          return { value: {} };
        },
        vendor: "test",
        version: 1,
      },
    };
    expect(() => validateProps(schema, {})).toThrow(/synchronous/);
    await new Promise((resolve) => setTimeout(resolve, 0));
  },
);
test("custom outputs must survive JSON", () => {
  for (const value of [
    new Map(),
    new Date(),
    1n,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -0,
    { x: undefined },
    Array(2),
    Symbol("a"),
  ]) {
    expect(() =>
      validateProps(
        z.unknown().transform(() => value),
        {},
      ),
    ).toThrow(/JSON/);
  }
});
