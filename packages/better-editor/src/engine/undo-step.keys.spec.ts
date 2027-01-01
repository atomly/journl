import { expect, test } from "vitest";
import { userEvent } from "vitest/browser";
import { linesOf, openNote, text } from "../testing/note";

test("one undo takes back all that was typed without a pause", async () => {
  const note = await openNote([text("First"), text("")]);
  await userEvent.click(note.getByRole("paragraph").last());
  await userEvent.keyboard("words");
  await expect.poll(() => linesOf(note)).toEqual(["First", "words"]);
  await userEvent.keyboard("{ControlOrMeta>}z{/ControlOrMeta}");
  await expect.poll(() => linesOf(note)).toEqual(["First", ""]);
});
