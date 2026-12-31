import { describe, expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { parseBlock } from "../testing/contract";
import { linesOf, openNote } from "../testing/note";

const line = (id: string, content = "") =>
  parseBlock({ content, id, type: "paragraph" });

describe.each([
  { role: "heading", typed: "# " },
  { role: "blockquote", typed: "> " },
  { role: "separator", typed: "---" },
])('"$typed" becomes a $role', ({ role, typed }) => {
  test.each([
    { below: ["Below"], keys: "{Backspace}", name: "Backspace" },
    { below: [], keys: "{Backspace}", name: "Backspace on the last line" },
    {
      below: ["Below"],
      keys: "{Shift>}{Backspace}{/Shift}",
      name: "Shift+Backspace",
    },
    {
      below: [],
      keys: "{Shift>}{Backspace}{/Shift}",
      name: "Shift+Backspace on the last line",
    },
  ])(
    "$name brings it back, and the next word stays behind it",
    async ({ below, keys }) => {
      const note = await openNote([
        line("first"),
        ...below.map((text) => line(text, text)),
      ]);
      await userEvent.click(note.getByRole("paragraph").first());
      await userEvent.keyboard(typed);
      await expect.element(note.getByRole(role)).toBeVisible();
      await userEvent.keyboard(`${keys}hello`);
      await expect
        .poll(() => linesOf(note))
        .toEqual([`${typed}hello`, ...below]);
      await expect.element(note.getByRole(role)).not.toBeInTheDocument();
      // Holding undo takes everything back.
      await userEvent.keyboard("{ControlOrMeta>}{z>9/}{/ControlOrMeta}");
      await expect.poll(() => linesOf(note)).toEqual(["", ...below]);
    },
  );
});
