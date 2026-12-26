import {
  block,
  openNote,
  savedBlocks,
  words,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  copied,
  expectOutline,
  lines,
  paste,
  placeCaret,
  selectLines,
} from "~/testing/browser/writing";

const cells = (...texts: string[]) => ({
  cells: texts.map((text) => ({
    content: [words(text)],
    type: "tableCell" as const,
  })),
});

test("a note copied as Markdown makes the same blocks when it is pasted", async ({
  page,
}) => {
  const written = [
    block("checkListItem", [words("Buy milk")], { props: { checked: true } }),
    block("checkListItem", [words("Bake")], { props: { checked: false } }),
    block("table", {
      headerRows: 1,
      rows: [cells("What", "How many"), cells("Milk | oat", "Two")],
      type: "tableContent",
    }),
    block("paragraph", [words("Not "), words("today", { strike: true })]),
  ];
  const source = await openNote(page, written);
  await expect(source.locator("td, th")).toHaveCount(4);
  await selectLines(lines(source).first(), lines(source).last());
  const markdown = await copied(source);
  expect(markdown).toContain("- [x] Buy milk\n- [ ] Bake");

  const editor = await openNote(page, []);
  await placeCaret(lines(editor).first(), 0);
  await paste(editor, { "text/plain": markdown });
  await expectOutline(editor, ["Buy milk", "Bake", "Not today"]);
  const items = editor.getByRole("checkbox", {
    name: "Checklist item complete",
  });
  await expect(items.first()).toBeChecked();
  await expect(items.last()).not.toBeChecked();
  await expect(editor.locator("td, th")).toHaveText([
    "What",
    "How many",
    "Milk | oat",
    "Two",
  ]);
  await expect(editor.locator("s")).toHaveText("today");
  await expect
    .poll(() => savedBlocks(page))
    .toMatchObject(written.map(({ id: _, ...rest }) => rest));
});
