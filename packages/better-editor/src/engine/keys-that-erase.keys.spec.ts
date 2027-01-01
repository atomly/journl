import { describe, expect, test } from "vitest";
import { type Locator, userEvent } from "vitest/browser";
import {
  block,
  click,
  isTouch,
  linesOf,
  mountNote,
  openNote,
  pageAround,
  text,
} from "../testing/note";
import { tableCells } from "../testing/table";
import { applyAcceptedOperations } from "./commands";

const table = () =>
  block("table", {
    rows: [{ cells: tableCells("one", "two") }],
    type: "tableContent",
  });
const divider = () => block("divider");
const card = () =>
  block("bookmark", undefined, { props: { label: "Card", source: "test" } });
const code = () =>
  block("codeBlock", "let a\nlet b", { props: { language: "typescript" } });
const nested = () => [
  text("Things to buy", [text("Soil"), text("Pots")]),
  text("Call Sam"),
];

const press = userEvent.keyboard;
const undo = "{ControlOrMeta>}z{/ControlOrMeta}";
const expectLines = (note: Locator, lines: string[]) =>
  expect.poll(() => linesOf(note)).toEqual(lines);

/** Click right of the text, which puts the cursor behind it. */
const clickBehind = (note: Locator, text: string) =>
  click(note.getByText(text, { exact: true }));
const clickBefore = (note: Locator, text: string) =>
  click(note.getByText(text, { exact: true }), { position: { x: 1, y: 12 } });
/** Select from the cursor to the end of this text. */
const shiftClickBehind = (note: Locator, text: string) =>
  click(note.getByText(text, { exact: true }), { modifiers: ["Shift"] });

test("Backspace in the first line inside a block joins that block", async () => {
  const note = await openNote(nested());
  await clickBefore(note, "Soil");
  await press("{Backspace}!");
  await expectLines(note, ["Things to buy!Soil", "  Pots", "Call Sam"]);
  await press("{ControlOrMeta>}zz{/ControlOrMeta}");
  await expectLines(note, ["Things to buy", "  Soil", "  Pots", "Call Sam"]);
});

test("Backspace and Delete next to a table leave the table alone", async () => {
  const note = await openNote([text("Above"), table(), text("Below")]);
  await clickBefore(note, "Below");
  await press("{Backspace}{Backspace}{Backspace}!");
  await expectLines(note, ["Above", "one | two", "!Below"]);
  await clickBehind(note, "Above");
  await press("{Delete}!");
  await expectLines(note, ["Above!", "one | two", "!Below"]);
});

test.each([
  ["two", "Below"],
  ["Above", "one"],
])("Enter over text from %s to %s changes nothing", async (from, to) => {
  const note = await openNote([text("Above"), table(), text("Below")]);
  const inside = { position: { x: 12, y: 12 } };
  await click(note.getByText(from), inside);
  await click(note.getByText(to), { ...inside, modifiers: ["Shift"] });
  await expect.poll(() => getSelection()?.isCollapsed).toBe(false);
  await press("{Enter}");
  await expectLines(note, ["Above", "one | two", "Below"]);
});

test.each([
  { above: table, after: "one | two!", name: "a table" },
  { above: code, after: "let a\nlet b!", name: "code" },
])(
  "Backspace in an empty line goes back into $name above",
  async ({ above, after }) => {
    const note = await openNote([above(), text(""), text("Last")]);
    await clickBefore(note, "Last");
    await press("{ArrowUp}{Backspace}!");
    await expectLines(note, [after, "Last"]);
  },
);

test("Backspace below a divider takes one thing at a time", async () => {
  const note = await openNote([text("Above"), divider(), text("Below")]);
  await clickBefore(note, "Below");
  // It selects the divider, removes it, and joins the lines.
  await press("{Backspace}");
  await expectLines(note, ["Above", "---", "Below"]);
  await press("{Backspace}");
  await expectLines(note, ["Above", "Below"]);
  await press("{Backspace}!");
  await expectLines(note, ["Above!Below"]);
});

test("Enter over text in two blocks removes it and starts a line", async () => {
  const note = await openNote([text("Keep"), text("First"), text("Second")]);
  await clickBefore(note, "First");
  await shiftClickBehind(note, "Second");
  await press("{Enter}!");
  await expectLines(note, ["Keep", "", "!"]);
  await press("{ControlOrMeta>}zz{/ControlOrMeta}");
  await expectLines(note, ["Keep", "First", "Second"]);
});

test("Tab moves the selected lines of code, and Shift+Tab moves them back", async () => {
  const note = await openNote([code()]);
  await click(note.getByRole("code"), { position: { x: 1, y: 12 } });
  await press("{Shift>}{ArrowDown}{End}{/Shift}{Tab}");
  await expectLines(note, ["\tlet a\n\tlet b"]);
  await press("{Shift>}{Tab}{/Shift}");
  await expectLines(note, ["let a\nlet b"]);
});

test("a table that moves keeps its picked cells, and a letter replaces them", async () => {
  const note = await openNote([text("Above"), table(), text("Below")]);
  const picked = () => note.element().querySelectorAll(".selectedCell").length;
  await clickBehind(note, "one");
  await shiftClickBehind(note, "two");
  await expect.poll(picked).toBe(2);
  await press("{ControlOrMeta>}{Shift>}{ArrowUp}{/Shift}{/ControlOrMeta}");
  await expectLines(note, ["one | two", "Above", "Below"]);
  expect(picked()).toBe(2);
  await press("!");
  await expectLines(note, [" | !", "Above", "Below"]);
});

test("code that becomes text keeps its lines, and undo brings back its language", async () => {
  const note = await openNote([text("Above"), code()]);
  const pre = note.getByRole("code");
  const language = () =>
    note
      .element()
      .querySelector("pre")
      ?.getAttribute("data-better-editor-attrs");
  expect(language()).toContain("typescript");
  await click(pre, { position: { x: 1, y: 12 } });
  await press("{Backspace}");
  await expect.element(pre).not.toBeInTheDocument();
  await expectLines(note, ["Above", "let a\nlet b"]);
  await press(undo);
  await expect.element(pre).toBeVisible();
  await expectLines(note, ["Above", "let a\nlet b"]);
  expect(language()).toContain("typescript");
});

describe("a selected block", () => {
  test("isn't replaced by a letter, and Enter goes into its text", async () => {
    const note = await openNote(nested());
    await clickBefore(note, "Things to buy");
    await press("{Escape}a{Enter}!");
    await expectLines(note, ["Things to buy!", "  Soil", "  Pots", "Call Sam"]);
  });

  // On an iPhone, Shift can be an automatic capital, so this is a plain Enter.
  test.skipIf(/iPhone/.test(navigator.userAgent))(
    "isn't replaced by a line break",
    async () => {
      const note = await openNote(nested());
      await clickBefore(note, "Things to buy");
      await press("{Escape}{Shift>}{Enter}{/Shift}{Enter}!");
      await expectLines(note, [
        "Things to buy!",
        "  Soil",
        "  Pots",
        "Call Sam",
      ]);
    },
  );

  test.skipIf(isTouch)(
    "isn't replaced by a letter next to other selected blocks",
    async () => {
      const note = await openNote(nested());
      // A box from right of the first line to the last one.
      await userEvent.dragAndDrop(
        note.getByText("Things to buy"),
        note.getByText("Call Sam"),
        {
          sourcePosition: { x: 250, y: 15 },
          steps: 8,
          targetPosition: { x: 20, y: 15 },
        },
      );
      const selected = () =>
        note.element().querySelectorAll("[data-block-selected]").length;
      await expect.poll(selected).toBe(4);
      await press("a{Shift>}{Enter}{/Shift}{Enter}!");
      await expectLines(note, [
        "Things to buy",
        "  Soil",
        "  Pots",
        "Call Sam!",
      ]);
    },
  );

  test.each([
    { block: divider, line: "---", name: "divider" },
    { block: card, line: "Card", name: "card" },
  ])(
    "stays when somebody clicks a $name and types",
    async ({ block, line }) => {
      const note = await openNote([text("Above"), block(), text("Below")]);
      await click(note.getByRole("separator").or(note.getByText("Card")));
      await press("a");
      await expectLines(note, ["Above", line, "Below"]);
      await press("{Enter}Next");
      await expectLines(note, ["Above", line, "Next", "Below"]);
    },
  );

  test("is not the same as a selected mention, which a letter replaces", async () => {
    const note = await openNote([
      block("paragraph", [
        { styles: {}, text: "See ", type: "text" },
        { props: { label: "Balcony", source: "test" }, type: "citation" },
        { styles: {}, text: " first", type: "text" },
      ]),
    ]);
    await expectLines(note, ["See Balcony first"]);
    await click(note.getByRole("paragraph"), { position: { x: 1, y: 12 } });
    await press("{ArrowRight>4/}{Shift>}{ArrowRight}{/Shift}it");
    await expectLines(note, ["See it first"]);
  });
});

describe("a note with only a divider and a card", () => {
  /** Click in the empty room under the note. */
  async function clickBelow(note: Locator, y: number) {
    await click(pageAround(), { position: { x: 100, y } });
    await expect.element(note).toHaveFocus();
  }

  test("isn't changed by a click below it, only by the first letter", async () => {
    const note = await openNote([divider(), card()]);
    await clickBelow(note, 200);
    // Far enough from the first click, so that it isn't a double click.
    await clickBelow(note, 240);
    await expectLines(note, ["---", "Card"]);
    await press("a");
    await expectLines(note, ["---", "Card", "a"]);
    // One undo is enough, so the clicks are no steps of their own.
    await press(undo);
    await expectLines(note, ["---", "Card"]);
  });

  test.each([
    { clicks: [200], name: "one click" },
    { clicks: [200, 240], name: "two clicks" },
  ])("can be continued after $name below it", async ({ clicks }) => {
    const note = await openNote([divider(), card()]);
    for (const y of clicks) await clickBelow(note, y);
    await press("Next");
    await expectLines(note, ["---", "Card", "Next"]);
  });

  test("leaves the focus and the page alone when another device writes in it", async () => {
    const lines = Array.from({ length: 60 }, (_, index) => `Line ${index}`);
    const { note } = await mountNote(
      lines.map((line) => text(line)),
      "Writing",
    );
    const last = card();
    // Below the edge of the screen.
    const cards = await mountNote([divider(), last], "Cards");
    await clickBehind(note, "Line 0");
    applyAcceptedOperations(cards.editor, [
      {
        afterId: last.id,
        block: text("Elsewhere"),
        parentId: null,
        type: "insert",
      },
    ]);
    await expectLines(cards.note, ["---", "Card", "Elsewhere"]);
    await press("!");
    await expectLines(note, ["Line 0!", ...lines.slice(1)]);
    await expectLines(cards.note, ["---", "Card", "Elsewhere"]);
    expect(scrollY).toBe(0);
  });
});
