import { expect, onTestFinished, test } from "vitest";
import { userEvent } from "vitest/browser";
import { click, linesOf, mountNote, pageAround, text } from "../testing/note";

/** A note whose cursor is after "Second", and that has lost the focus. */
async function noteWithoutFocus() {
  const { editor, note } = await mountNote([text("First"), text("Second")]);
  await click(note.getByText("Second"), { position: { x: 1, y: 8 } });
  await userEvent.keyboard("{End}");
  await click(pageAround(), { position: { x: 100, y: 200 } });
  await expect.element(note).not.toHaveFocus();
  return { editor, note };
}

// The browser reports a new cursor a moment after the focus, so each test acts
// without a pause.

test("a click that focuses the note keeps its place", async () => {
  const { note } = await noteWithoutFocus();
  await userEvent.click(note.getByText("First"), { position: { x: 1, y: 8 } });
  await userEvent.keyboard("!");
  await expect.poll(() => linesOf(note)).toEqual(["!First", "Second"]);
});

test("a key right after the focus moves the cursor from its old place", async () => {
  const { editor, note } = await noteWithoutFocus();
  editor.view.focus();
  await userEvent.keyboard("{Home}!");
  await expect.poll(() => linesOf(note)).toEqual(["First", "!Second"]);
});

test("Tab goes back to the old cursor", async () => {
  const { note } = await noteWithoutFocus();
  await userEvent.tab();
  await expect.element(note).toHaveFocus();
  await userEvent.keyboard("!");
  await expect.poll(() => linesOf(note)).toEqual(["First", "Second!"]);
});

test("a click, an arrow and a deletion without a pause work in one place", async () => {
  const { note } = await mountNote([text("First"), text(""), text("Last")]);
  await userEvent.click(note.getByText("Last"), { position: { x: 1, y: 8 } });
  await userEvent.keyboard("{ArrowUp}{Backspace}!");
  await expect.poll(() => linesOf(note)).toEqual(["First!", "Last"]);
});

test("Enter right after End splits the line at its end", async () => {
  const { note } = await mountNote([text("First"), text("Last")]);
  await userEvent.click(note.getByText("First"), { position: { x: 1, y: 8 } });
  await userEvent.keyboard("{End}{Enter}!");
  await expect.poll(() => linesOf(note)).toEqual(["First", "!", "Last"]);
});

/** On a busy page, the browser reports a new cursor only after the next keys. */
function holdReports() {
  const hold = (event: Event) => event.stopImmediatePropagation();
  window.addEventListener("selectionchange", hold, true);
  onTestFinished(() =>
    window.removeEventListener("selectionchange", hold, true),
  );
}

test("Enter splits the line where the keys before it went", async () => {
  const { note } = await mountNote([text("Outer"), text("Inner")]);
  await click(note.getByText("Inner"));
  holdReports();
  await userEvent.keyboard("{ArrowUp}{End}{Enter}Below");
  await expect.poll(() => linesOf(note)).toEqual(["Outer", "Below", "Inner"]);
});
