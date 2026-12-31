import type { Page } from "@playwright/test";
import {
  assistantWrites,
  edited,
  modelAnswers,
} from "~/testing/browser/assistant";
import {
  block,
  createNote,
  documentOf,
  openNote,
  savedBlocks,
  writeToDocument,
} from "~/testing/browser/document-writer";
import {
  documentApi,
  expect,
  requests,
  test,
} from "~/testing/browser/fixtures";
import {
  expectOutline,
  expectSelected,
  leadsTo,
  lines,
  paste,
  placeCaret,
  saveStatus,
  selectLines,
  settle,
} from "~/testing/browser/writing";

test.use({ journalPagination: true });
test.beforeEach(({ browserName }) => {
  test.skip(browserName !== "chromium", "Desktop chat and keyboard selection");
});

const update = (id: string, content: string) => ({
  data: { content, type: "paragraph" as const },
  id,
  type: "update" as const,
});

/** Select this word with the keyboard. */
async function selectWord(page: Page, text: string, word: string) {
  const line = page.getByRole("textbox", { name: "Document editor" });
  await placeCaret(line.getByText(text, { exact: true }), text.indexOf(word));
  for (const _ of word) await page.keyboard.press("Shift+ArrowRight");
  await expectSelected(page, word);
}

/**
 * Count what this tab hears of new writing from now on. Call it before the
 * page opens.
 *
 * @returns How often it heard of some.
 */
async function hearWriting(page: Page) {
  await page.addInitScript((changes) => {
    let times = 0;
    const BrowserEventSource = window.EventSource;
    window.EventSource = class extends BrowserEventSource {
      constructor(url: string | URL, options?: EventSourceInit) {
        super(url, options);
        if (!String(url).startsWith(changes)) return;
        this.addEventListener("message", ({ data }) => {
          // The first message of a connection has no writing in it.
          if (JSON.parse(data).update) Reflect.set(window, "heard", ++times);
        });
      }
    };
  }, `${documentApi.changes}?`);
  return () => page.evaluate((): number => Reflect.get(window, "heard") ?? 0);
}

async function ask(page: Page) {
  const composer = page
    .getByPlaceholder("Ask anything...")
    .filter({ visible: true });
  const toggle = page.getByRole("button", {
    exact: true,
    name: "Toggle Chat Sidebar",
  });
  if (!(await composer.isVisible())) await toggle.click();
  await composer.fill("Improve this");
  await composer.press("Enter");
}

test("an edit of the assistant fits in with what others wrote meanwhile", {
  tag: "@computer",
}, async ({ page }) => {
  await assistantWrites(page);
  const model = await modelAnswers(page);
  const heard = await hearWriting(page);
  const other = block("paragraph", "Another line");
  const editor = await openNote(page, [
    block("paragraph", "Keep the old words"),
    other,
    block("table", {
      rows: [
        {
          cells: [
            { content: "An old cell", type: "tableCell" },
            { content: "Its neighbor", type: "tableCell" },
          ],
        },
      ],
      type: "tableContent",
    }),
  ]);
  await selectWord(page, "Keep the old words", "old");
  await ask(page);
  const first = await model.next();
  const documentId = await documentOf(page);
  await writeToDocument(page.request, documentId, () => [
    {
      afterId: null,
      block: block("paragraph", "Added above"),
      parentId: null,
      type: "insert",
    },
  ]);
  // The note shows it only when the assistant is done.
  await expect.poll(heard).toBeGreaterThan(0);
  const shown = lines(page.getByRole("textbox", { name: "Document editor" }));
  await first.answer(...edited(update(first.id, "new")));
  await expect(shown.nth(1)).toHaveText("Keep the new words");
  await expect(shown.first()).toHaveText("Added above");

  // In a table, only the selected words change.
  await selectWord(page, "An old cell", "old");
  await ask(page);
  const second = await model.next();
  const before = await heard();
  await writeToDocument(page.request, documentId, () => [
    update(other.id, "Another line, changed"),
  ]);
  await expect.poll(heard).toBeGreaterThan(before);
  await second.answer(...edited(update(second.id, "new")));
  await expect(editor.locator("td")).toHaveText([
    "An new cell",
    "Its neighbor",
  ]);
  await expect(shown.nth(2)).toHaveText("Another line, changed");

  // Undo takes back one edit of the assistant at a time, and nothing else.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor.locator("td").first()).toHaveText("An old cell");
  await expect(shown.nth(1)).toHaveText("Keep the new words");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(shown.nth(1)).toHaveText("Keep the old words");
  await expect(shown.first()).toHaveText("Added above");
  await expect(shown.nth(2)).toHaveText("Another line, changed");
  await expect(saveStatus(page)).toContainText("Saved");
});

test("an edit that fails, or changes nothing, leaves the writing as it was", async ({
  page,
}) => {
  await assistantWrites(page);
  const model = await modelAnswers(page);
  const editor = await openNote(page, [
    block("paragraph", "Keep the old words"),
    block("paragraph", "Second line"),
  ]);
  const before = ["Keep the old words", "Second line"];
  const badge = page.getByRole("region", { name: "AI writing" });
  const incomplete = "The AI edit did not complete. Please retry.";
  const failures = [
    {
      events: () => [{ errorText: "Provider failed", type: "error" }],
      message: "Provider failed",
    },
    // The connection ended before the assistant was done.
    {
      events: (id: string) => edited(update(id, "bad")).slice(0, 1),
      message: incomplete,
    },
    {
      events: () => [{ finishReason: "length", type: "finish" }],
      message: incomplete,
    },
    // Only what was selected may change.
    {
      events: () => edited({ id: crypto.randomUUID(), type: "remove" }),
      message: "",
    },
  ];
  for (const { events, message } of failures) {
    await selectWord(page, "Keep the old words", "old");
    await ask(page);
    const request = await model.next();
    await request.answer(...events(request.id));
    await expect(badge.getByRole("status")).toContainText(message);
    await expect(badge.getByRole("button")).toHaveCount(0);
    await expect(editor).toBeEditable();
    await expectOutline(editor, before);
  }
  await selectWord(page, "Keep the old words", "old");
  await ask(page);
  const same = await model.next();
  await same.answer(...edited(update(same.id, "old")));
  await expect(page.getByText("No changes were made.").first()).toBeAttached();
  await expect(badge).toHaveCount(0);
  await expectOutline(editor, before);
  // There is nothing to undo, and the note was never saved.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expectOutline(editor, before);

  // Parts of two lines are not something the assistant can replace.
  await selectWord(page, "Keep the old words", "words");
  await page.keyboard.press("Shift+ArrowDown");
  await settle(page);
  await ask(page);
  await expect(page.getByText(/complete sibling blocks/).first()).toBeVisible();
  expect(model.count()).toBe(0);
  await expectOutline(editor, before);
});

test("whole lines can become other blocks, and the lines around them stay", async ({
  page,
}) => {
  await assistantWrites(page);
  const model = await modelAnswers(page);
  const [one, two, three] = ["One", "Two", "Three"].map((content) =>
    block("paragraph", content),
  );
  if (!one || !two || !three) throw new Error("Missing blocks");
  const editor = await openNote(page, [
    block("paragraph", "Parent", { children: [one, two] }),
    three,
  ]);
  await selectLines(lines(editor).nth(1), lines(editor).nth(2));
  await ask(page);
  const request = await model.next();
  expect(request.id).toBe(one.id);
  await request.answer(
    ...edited(
      { id: two.id, type: "remove" },
      {
        data: { content: "Merged", props: { level: 3 }, type: "heading" },
        id: one.id,
        type: "update",
      },
    ),
  );
  await expectOutline(editor, ["Parent", "  Merged", "Three"]);
  await expect(editor.getByRole("heading", { level: 3 })).toHaveText("Merged");
  await expect
    .poll(async () => {
      const [parent, last] = await savedBlocks(page);
      return [parent?.children?.map(({ id }) => id), last?.id];
    })
    .toEqual([[one.id], three.id]);
});

test("a reference finishes its lookup after the assistant is done", async ({
  page,
}) => {
  await assistantWrites(page);
  const model = await modelAnswers(page);
  const title = `Looked up ${crypto.randomUUID().slice(0, 4)}`;
  const { url } = await createNote(page, title);
  const editor = await openNote(page, [
    block("paragraph", "Keep the old words"),
    block("paragraph", "See "),
  ]);
  let finish = () => {};
  const held = new Promise<void>((resolve) => {
    finish = resolve;
  });
  await page.route(requests.lookups, async (route) => {
    await held;
    await route.continue();
  });
  await placeCaret(lines(editor).last());
  await paste(editor, { "text/plain": new URL(url, page.url()).href });
  await expect(editor.locator("a")).toHaveCount(1);
  await selectWord(page, "Keep the old words", "old");
  await ask(page);
  const request = await model.next();
  const looked = page.waitForResponse(requests.lookups);
  finish();
  await looked;
  await request.answer(...edited(update(request.id, "new")));
  await expectOutline(editor, ["Keep the new words", `See ${title}`]);
  await expect(editor.locator("a")).toHaveAttribute("href", leadsTo(url));
});
