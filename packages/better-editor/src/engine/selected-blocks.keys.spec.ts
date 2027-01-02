import "../ui/editor.css";
import { describe, expect, onTestFinished, test, vi } from "vitest";
import { type Locator, page, userEvent } from "vitest/browser";
import {
  block,
  click,
  isTouch,
  linesOf,
  openNote,
  pageAround,
  text,
} from "../testing/note";

const press = userEvent.keyboard;
const extendDown = "{Shift>}{ArrowDown}{/Shift}";
const extendUp = "{Shift>}{ArrowUp}{/Shift}";
const undo = "{ControlOrMeta>}z{/ControlOrMeta}";
const expectLines = (note: Locator, lines: string[]) =>
  expect.poll(() => linesOf(note)).toEqual(lines);

const names = ["Tea", "Bread", "Jam", "Honey"];
const shopping = () => names.map((name) => text(name));
const card = () =>
  block("bookmark", undefined, { props: { label: "Card", source: "test" } });
const divider = () => block("divider");

/** The blocks with the color of selected blocks, without the ones in them. */
const selectedIn = (note: Locator) =>
  linesOf(note).filter((_, index) => {
    const line = note.element().querySelectorAll("[data-better-editor-body]");
    return line[index]?.closest("[data-selected]");
  });
const expectSelected = (note: Locator, lines: string[]) =>
  expect.poll(() => selectedIn(note)).toEqual(lines);

async function selectWithKeys(note: Locator, first: string, last: string) {
  await click(note.getByText(first, { exact: true }));
  await press("{Escape}");
  const count = names.indexOf(last) - names.indexOf(first);
  for (let step = 0; step < count; step++) await press(extendDown);
}

/** Draw a box from the empty room beside the first line to the last one. */
const selectWithBox = (note: Locator, first: string, last: string) =>
  userEvent.dragAndDrop(
    note.getByText(first, { exact: true }),
    note.getByText(last, { exact: true }),
    {
      sourcePosition: { x: 250, y: 12 },
      steps: 8,
      targetPosition: { x: 20, y: 12 },
    },
  );

/** Select from one text to the other, and press the handle beside them. */
async function selectWithHandle(note: Locator, first: string, last: string) {
  await click(note.getByText(first, { exact: true }));
  if (first !== last)
    await click(note.getByText(last, { exact: true }), {
      modifiers: ["Shift"],
    });
  const handle = pageAround().getByRole("button", { name: "Block actions" });
  await click(handle);
  // It opens the menu too, which takes the keys until it is closed.
  await press("{Escape}");
  await expect.element(note).toHaveFocus();
}

const ways = [
  { select: selectWithKeys, way: "Escape and Shift+Down" },
  { select: selectWithBox, way: "a box" },
  { select: selectWithHandle, way: "the handle" },
];
const copy = "{ControlOrMeta>}c{/ControlOrMeta}";
const paste = "{ControlOrMeta>}v{/ControlOrMeta}";
/** What is left after these keys, for one and for two selected blocks. */
const results = [
  {
    keys: ["{ArrowUp}!", "{ArrowLeft}!", "{Escape}!"],
    one: ["Tea", "!Bread", "Jam", "Honey"],
    two: ["Tea", "!Bread", "Jam", "Honey"],
  },
  {
    keys: ["{ArrowDown}!", "{ArrowRight}!"],
    one: ["Tea", "Bread!", "Jam", "Honey"],
    two: ["Tea", "Bread", "Jam!", "Honey"],
  },
  { keys: ["!", `{Delete}${undo}`], one: names, two: names },
  {
    keys: ["{Delete}!", "{Backspace}!"],
    one: ["Tea!", "Jam", "Honey"],
    two: ["Tea!", "Honey"],
  },
  {
    keys: [`${copy}{ArrowDown}{Enter}${paste}`],
    one: ["Tea", "Bread", "Bread", "Jam", "Honey"],
    two: ["Tea", "Bread", "Jam", "Bread", "Jam", "Honey"],
  },
];
const cases = results.flatMap(({ keys, one, two }) =>
  keys.flatMap((key) => [
    { key, last: "Bread", lines: one, selected: ["Bread"] },
    { key, last: "Jam", lines: two, selected: ["Bread", "Jam"] },
  ]),
);

// A phone has no Shift and no box. Its handle has tests of its own.
describe.skipIf(isTouch).each(ways)("selected with $way", ({ select }) => {
  test.each(cases)(
    "$selected, then $key",
    async ({ key, last, lines, selected }) => {
      // Wide enough for the menu of a computer.
      await page.viewport(1024, 768);
      const note = await openNote(shopping(), { handle: true });
      await select(note, "Bread", last);
      await expectSelected(note, selected);
      await press(key);
      await expectLines(note, lines);
    },
  );
});

/** A busy computer draws late, and a menu takes the focus when it is drawn. */
function drawLate() {
  const draw = window.requestAnimationFrame;
  const spy = vi
    .spyOn(window, "requestAnimationFrame")
    .mockImplementation((callback) =>
      window.setTimeout(() => draw(callback), 300),
    );
  onTestFinished(() => spy.mockRestore());
}

describe.skipIf(isTouch)("Escape right after a menu opens", () => {
  test("leaves the blocks of the handle selected", async () => {
    await page.viewport(1024, 768);
    const note = await openNote(shopping(), { handle: true });
    await click(note.getByText("Bread"));
    const handle = pageAround().getByRole("button", { name: "Block actions" });
    await expect.element(handle).toBeVisible();
    drawLate();
    await click(handle);
    await press("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expectSelected(note, ["Bread"]);
    await press("{Delete}!");
    await expectLines(note, ["Tea!", "Jam", "Honey"]);
  });

  test("leaves the cursor in the text after a right click", async () => {
    await page.viewport(1024, 768);
    const note = await openNote(shopping(), { handle: true });
    await click(note.getByText("Bread"));
    await press("{End}");
    drawLate();
    await click(note.getByText("Bread"), { button: "right" });
    await expect.element(page.getByRole("menu")).toBeInTheDocument();
    await press("{Escape}");
    await expect.element(page.getByRole("menu")).not.toBeInTheDocument();
    await expectSelected(note, []);
  });
});

describe.skipIf(isTouch)("Shift+Up and Shift+Down", () => {
  test("add a block, and take the last one away again", async () => {
    const note = await openNote(shopping());
    await selectWithKeys(note, "Bread", "Jam");
    await press(extendUp);
    await expectSelected(note, ["Bread"]);
    await press(extendUp);
    await expectSelected(note, ["Tea", "Bread"]);
    // Nothing is above it.
    await press(extendUp);
    await expectSelected(note, ["Tea", "Bread"]);
    await press(extendDown);
    await expectSelected(note, ["Bread"]);
    await press(extendDown + extendDown + extendDown);
    await expectSelected(note, ["Bread", "Jam", "Honey"]);
  });

  test("leave the cursor below blocks that were selected from there", async () => {
    const note = await openNote(shopping());
    await click(note.getByText("Jam"));
    await press(`{Escape}${extendUp}{Delete}!`);
    await expectLines(note, ["Tea", "!Honey"]);
  });

  test("keep the blocks when somebody types", async () => {
    const note = await openNote(shopping());
    await selectWithKeys(note, "Bread", "Jam");
    await press("!");
    await expectSelected(note, ["Bread", "Jam"]);
    await expectLines(note, names);
  });

  test("select nested blocks like a box does", async () => {
    const note = await openNote([
      text("Shopping", [text("Tea"), text("Bread")]),
      text("Call Sam"),
    ]);
    await click(note.getByText("Tea"));
    await press(`{Escape}${extendDown}`);
    await expectSelected(note, ["  Tea", "  Bread"]);
    await press(extendDown);
    const all = ["Shopping", "  Tea", "  Bread", "Call Sam"];
    await expectSelected(note, all);
    await press(extendUp);
    await expectSelected(note, all.slice(0, 3));
  });
});

describe("a block without text", () => {
  const withCard = () => [text("Above"), card(), text("Below")];

  test("gives the cursor to the lines beside it", async () => {
    const note = await openNote(withCard());
    await click(note.getByText("Card"));
    await expectSelected(note, ["Card"]);
    await press("{Escape}");
    await expectSelected(note, ["Card"]);
    await press("{ArrowDown}!");
    await expectLines(note, ["Above", "Card", "!Below"]);
    await click(note.getByText("Card"));
    await press("{ArrowUp}!");
    await expectLines(note, ["Above!", "Card", "!Below"]);
  });

  test.skipIf(isTouch)("is passed when it ends a selection", async () => {
    const note = await openNote(withCard());
    await click(note.getByText("Above"));
    await press(`{Escape}${extendDown}`);
    await expectSelected(note, ["Above", "Card"]);
    await press("{ArrowDown}!");
    await expectLines(note, ["Above", "Card", "!Below"]);
  });

  test("leaves the cursor in the line that it was deleted from", async () => {
    const note = await openNote([text("Above"), divider(), text("Below")]);
    await click(note.getByText("Above"));
    await press("{End}{Delete}{Delete}!");
    await expectLines(note, ["Above!", "Below"]);
  });
});
