import { block, openNote, pointsTo } from "~/testing/browser/document-writer";
import {
  expect,
  refuseSavesLater,
  reviewRefusedEdits,
  test,
} from "~/testing/browser/fixtures";
import {
  blockAction,
  blockBar,
  blockHandle,
  expectHandleBeside,
  expectOutline,
  lines,
  outline,
  pageText,
  placeCaret,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });

for (const open of ["block menu", "colors"] as const)
  test(`a note that can no longer be edited ignores its controls (open: ${open})`, async ({
    page,
    isMobile,
  }) => {
    const editor = await openNote(page, [
      block("paragraph", "Alpha"),
      block("checkListItem", "Task"),
      block("codeBlock", "const a = 1;", { props: { language: "typescript" } }),
      block("referenceCard", undefined, {
        props: pointsTo({ url: "https://example.com/" }),
      }),
    ]);
    const note = pageText(page);
    const alpha = lines(note).first();
    const refuse = await refuseSavesLater(page);
    await placeCaret(alpha);
    await page.keyboard.type("!");
    if (open === "colors") {
      await page.keyboard.press("Shift+ArrowLeft");
      await settle(page);
      await page.getByRole("button", { exact: true, name: "Colors" }).click();
      await expect(
        page.getByRole("button", { exact: true, name: "Text red" }),
      ).toBeVisible();
    } else {
      if (!isMobile) await alpha.hover();
      await expectHandleBeside(alpha);
      await blockHandle(page).click();
      await expect(blockAction(page, "Delete block")).toBeVisible();
    }
    refuse();
    const editAgain = await reviewRefusedEdits(page);

    const before = await outline(note);
    // Nothing that is still open can be used.
    for (const role of ["menuitem", "option"] as const)
      await expect(page.getByRole(role, { disabled: false })).toHaveCount(0);
    await expect(
      blockBar(page).getByRole("button", { disabled: false }),
    ).toHaveCount(0);
    for (const name of ["Text red", "Block actions", "Reference actions"])
      await expect(
        page.getByRole("button", { disabled: false, exact: true, name }),
      ).toHaveCount(0);
    const checkbox = note.getByRole("checkbox");
    const language = note.getByRole("combobox", { name: "Code language" });
    await checkbox.click({ force: true });
    await expect(checkbox).not.toBeChecked();
    if (await language.count()) await language.click({ force: true });
    await expect(page.getByRole("option")).toHaveCount(0);
    await alpha.click();
    for (const key of ["x", "Enter", "Backspace", "Tab", "ControlOrMeta+z"])
      await page.keyboard.press(key);
    expect(await outline(note)).toEqual(before);
    await expect(note.getByRole("article")).toHaveCount(1);
    await expect(checkbox).not.toBeChecked();

    // After the refused edit is gone, everything works again.
    await editAgain();
    await expect(editor).toBeEditable();
    await expect(alpha).toHaveText("Alpha");
    await checkbox.check();
    await placeCaret(alpha);
    if (!isMobile) await alpha.hover();
    await expectHandleBeside(alpha);
    await blockHandle(page).click();
    await blockAction(page, "Duplicate block").click();
    await expectOutline(editor, ["Alpha", "Alpha", "Task", "const a = 1;"]);
    await expect(checkbox).toBeChecked();
  });
