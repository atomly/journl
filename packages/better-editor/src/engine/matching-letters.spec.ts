import { describe, expect, test } from "vitest";
import { matchingLetters } from "./matching-letters";

/** The new text, with everything that is not a kept letter in brackets. */
function show(before: string, after: string) {
  const letters = Array.from(after);
  let from = 0;
  let shown = "";
  const add = (to: number) => {
    if (to > from) shown += `[${letters.slice(from, to).join("")}]`;
  };
  for (const [, at] of matchingLetters(Array.from(before), letters)) {
    add(at);
    shown += letters[at];
    from = at + 1;
  }
  add(letters.length);
  return shown;
}

test.each([
  ["", "new", "[new]"],
  ["old", "", ""],
  ["same", "same", "same"],
  ["buy milk", "please buy milk today", "[please ]buy milk[ today]"],
  ["ab", "xxaxxbxx", "[xx]a[xx]b[xx]"],
  ["one two three", "two! three", "two[!] three"],
  ["a very long title", "title!", "title[!]"],
  ["aaa", "aaaa", "aaa[a]"],
  ["🙂🙃", "🙂 🙃!", "🙂[ ]🙃[!]"],
])("%j edited to %j", (before, after, expected) => {
  expect(show(before, after)).toBe(expected);
});

describe("a rewritten word does not reuse letters of the old one", () => {
  test.each([
    ["cat", "a tiger", "[a tiger]"],
    ["nested", "saved1", "[saved1]"],
    ["nested", "1nexxxx", "[1nexxxx]"],
    ["the nested list", "the saved1 list", "the [saved1] list"],
  ])("%j edited to %j", (before, after, expected) => {
    expect(show(before, after)).toBe(expected);
  });
});

test("random additions and deletions are found, also in a long text", () => {
  let next = 7919;
  const random = (limit: number) => {
    next = (next * 48271) % 2147483647;
    return next % limit;
  };
  // Every letter appears once, so there is only one right answer.
  for (const length of [1, 5, 40, 20_000]) {
    for (let round = 0; round < 20; round++) {
      const before = Array.from({ length }, (_, i) => `old${i}`);
      const after = [...before];
      const deletes = random(3) === 0;
      for (let change = 0; change < 12; change++) {
        const at = random(after.length + 1);
        if (deletes && random(2)) after.splice(at, 1);
        else after.splice(at, 0, `new${change}`);
      }
      const matches = matchingLetters(before, after);
      expect(matches.map(([i]) => before[i])).toEqual(
        matches.map(([, j]) => after[j]),
      );
      const kept = after.filter((letter) => letter.startsWith("old")).length;
      if (deletes) expect(matches.length).toBeLessThanOrEqual(kept);
      else expect(matches).toHaveLength(kept);
    }
  }
});
