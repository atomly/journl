import { expect, test } from "vitest";
import { cdp, type Locator, userEvent } from "vitest/browser";
import { block, click, linesOf, openNote, text } from "../testing/note";

const expectLines = (note: Locator, lines: string[]) =>
  expect.poll(() => linesOf(note)).toEqual(lines);
const start = { position: { x: 1, y: 12 } };
const twoLines = () => openNote([text("First"), text("Second")]);

test("Enter at the start of a line adds an empty one above it", async () => {
  const note = await twoLines();
  await click(note.getByText("Second"), start);
  await userEvent.keyboard("{Enter}!");
  await expectLines(note, ["First", "", "!Second"]);
});

test("Enter inside a line puts the rest below it", async () => {
  const note = await twoLines();
  await click(note.getByText("Second"), start);
  await userEvent.keyboard("{ArrowRight}{ArrowRight}{Enter}!");
  await expectLines(note, ["First", "Se", "!cond"]);
});

test("Shift+Enter inside a line breaks it", async () => {
  const note = await twoLines();
  await click(note.getByText("Second"), start);
  await userEvent.keyboard("{ArrowRight}{ArrowRight}");
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}!");
  await expectLines(note, ["First", "Se\n!cond"]);
});

test("Enter at the start of a list item adds an empty one above it", async () => {
  const note = await openNote([
    block("bulletListItem", "First"),
    block("bulletListItem", "Second"),
  ]);
  await click(note.getByText("Second"), start);
  await userEvent.keyboard("{Enter}!");
  await expectLines(note, ["First", "", "!Second"]);
});

// An iPhone reports an automatic capital as Shift.
test.runIf(/iPhone/.test(navigator.userAgent))(
  "Enter on a card starts a line when the next letter is a capital",
  async () => {
    const note = await openNote([
      block("bookmark", undefined, {
        props: { label: "Card", source: "test" },
      }),
      text("Below"),
    ]);
    await click(note.getByText("Card"));
    await userEvent.keyboard("{Shift>}{Enter}{/Shift}!");
    await expectLines(note, ["Card", "!", "Below"]);
  },
);

test.runIf(/Android/.test(navigator.userAgent))(
  "Enter works while the keyboard of a phone still composes a word",
  async () => {
    const note = await twoLines();
    await click(note.getByText("Second"), start);
    await userEvent.keyboard("{ArrowRight}{ArrowRight}");
    const phone = cdp();
    await phone.send("Input.imeSetComposition", {
      selectionEnd: 4,
      selectionStart: 4,
      text: "word",
    });
    // Such a keyboard doesn't name its keys. Their code is always 229.
    const key = { windowsVirtualKeyCode: 229 };
    await phone.send("Input.dispatchKeyEvent", { ...key, type: "rawKeyDown" });
    await phone.send("Input.dispatchKeyEvent", {
      ...key,
      key: "Enter",
      text: "\r",
      type: "char",
    });
    await phone.send("Input.insertText", { text: "!" });
    await expectLines(note, ["First", "Seword", "!cond"]);
  },
);
