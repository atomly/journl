import { expect, test } from "vitest";
import { paginateSiblings } from "./read";

const edges = ["a", "b", "c", "d"].map((id) => ({ id }));

test("unchanged pagination returns every sibling once", () => {
  const first = paginateSiblings(edges, undefined, 2);
  const second = paginateSiblings(edges, first.nextCursor, 2);
  expect(second.resetRequired).toBe(false);
  expect([...first.edges, ...second.edges]).toEqual(edges);
  expect(second.nextCursor).toBeUndefined();
});

test("a cursor moved to the tail restarts rather than silently skipping siblings", () => {
  const first = paginateSiblings(edges, undefined, 2);
  const reordered = ["a", "c", "d", "b"].map((id) => ({ id }));
  const second = paginateSiblings(reordered, first.nextCursor, 2);
  expect(second.resetRequired).toBe(true);
  expect(second.edges).toEqual(reordered.slice(0, 2));
});

test("deleted cursors explicitly request replacement of loaded pages", () => {
  const first = paginateSiblings(edges, undefined, 2);
  const remaining = edges.filter((edge) => edge.id !== "b");
  expect(paginateSiblings(remaining, first.nextCursor, 2)).toMatchObject({
    edges: remaining.slice(0, 2),
    resetRequired: true,
  });
  expect(paginateSiblings([], first.nextCursor, 2)).toMatchObject({
    edges: [],
    resetRequired: true,
  });
});

test("a sibling insertion before the cursor invalidates its revision", () => {
  const first = paginateSiblings(edges, undefined, 2);
  expect(
    paginateSiblings([{ id: "new" }, ...edges], first.nextCursor, 2)
      .resetRequired,
  ).toBe(true);
});
