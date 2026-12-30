import {
  block,
  openNote,
  pointsTo,
  savedIds,
} from "~/testing/browser/document-writer";
import { expect, test } from "~/testing/browser/fixtures";
import {
  expectOutline,
  lines,
  paste,
  saveStatus,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

const start = () => [
  block("divider"),
  block("referenceCard", undefined, {
    props: pointsTo({ url: "https://example.com/" }),
  }),
];

for (const input of ["typing", "Enter", "paste", "composing"] as const)
  test(`a note with only a divider and a card can be continued by ${input}`, async ({
    page,
    browserName,
  }) => {
    const below = input === "typing" || input === "composing";
    test.skip(
      below && browserName !== "chromium",
      "The arrow keys go below a card on a desktop, and only Chromium can compose in a test",
    );
    const editor = await openNote(page, start());
    const ids = await savedIds(page);
    await expect(editor.getByRole("article")).toBeVisible();
    // Opening the note and going into it adds nothing.
    await editor.focus();
    await expect(lines(editor)).toHaveCount(0);
    expect(await savedIds(page)).toEqual(ids);
    if (below) {
      await editor.getByRole("article").click({ position: { x: 12, y: 12 } });
      await page.keyboard.press("ArrowDown");
      await settle(page);
    }
    let written = ["Typed"];
    if (input === "paste") {
      await paste(editor, { "text/plain": "Pasted\n\n- First\n- Second" });
      written = ["Pasted", "• First", "• Second"];
    } else if (input === "composing") {
      const keyboard = await page.context().newCDPSession(page);
      await keyboard.send("Input.imeSetComposition", {
        selectionEnd: 1,
        selectionStart: 1,
        text: "あ",
      });
      await keyboard.send("Input.insertText", { text: "あ" });
      written = ["あ"];
    } else {
      if (input === "Enter") {
        await page.keyboard.press("Enter");
        await expect(lines(editor)).toHaveCount(1);
      }
      await page.keyboard.type("Typed");
    }
    await expectOutline(editor, written);
    await expect(editor.getByRole("separator")).toHaveCount(1);
    await expect(editor.getByRole("article")).toHaveCount(1);
    await expect(saveStatus(page)).toContainText("Saved");
    await expect
      .poll(async () => (await savedIds(page)).filter((id) => ids.includes(id)))
      .toEqual(ids);
    if (below) expect((await savedIds(page)).slice(0, ids.length)).toEqual(ids);
    expect(new Set(await savedIds(page)).size).toBe(
      ids.length + written.length,
    );
    await page.reload();
    await expectOutline(editor, written);
  });

test("typing in a note with only dividers starts a line below them, without a click", async ({
  page,
}) => {
  const editor = await openNote(page, [block("divider"), block("divider")]);
  const ids = await savedIds(page);
  await page.reload();
  await expect(editor).toBeEditable();
  await editor.focus();
  await page.keyboard.type("Typed");
  await expectOutline(editor, ["Typed"]);
  await expect(saveStatus(page)).toContainText("Saved");
  // The dividers stay, and the line is the last one.
  await expect
    .poll(async () => (await savedIds(page)).slice(0, 2))
    .toEqual(ids);
  await page.reload();
  await expectOutline(editor, ["Typed"]);
  await expect(editor.getByRole("separator")).toHaveCount(2);
});
