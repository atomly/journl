import type { DocumentBlock, DocumentOperation } from "@acme/document";
import { assistantWrites } from "~/testing/browser/assistant";
import { browserFixture } from "~/testing/browser/data";
import { savedBlocks } from "~/testing/browser/document-writer";
import { expect, journalEditor, test } from "~/testing/browser/fixtures";
import {
  expectSelected,
  lines,
  outline,
  saveStatus,
} from "~/testing/browser/writing";

/** Where this account's notes are. */
const home = `/w/${browserFixture.workspaces.owner}`;

declare global {
  interface Window {
    aiWriterFixture: {
      request?: { blocks: { id: string }[] };
      controller?: ReadableStreamDefaultController<Uint8Array>;
    };
  }
}

const textOf = ({ content }: DocumentBlock) =>
  typeof content === "string"
    ? content
    : Array.isArray(content)
      ? content
          .map((part) =>
            typeof part === "object" && part.type === "text" ? part.text : "",
          )
          .join("")
      : "";

// Only model responses are replaced. Authentication, editor, and saves stay real.
for (const mode of ["complete", "cancel", "blocks", "overlap"] as const)
  test(`AI inline writing: ${mode}, editor locking, and persistent Undo`, async ({
    page,
  }, info) => {
    test.skip(
      info.project.name !== "desktop-chromium",
      "Desktop chat and keyboard acceptance",
    );
    const date =
      mode === "complete"
        ? "1987-02-03"
        : mode === "cancel"
          ? "1987-02-04"
          : mode === "overlap"
            ? "1987-02-06"
            : "1987-02-05";
    await page.addInitScript(() => {
      const fetch = window.fetch.bind(window);
      window.aiWriterFixture = {};
      window.fetch = async (...args) => {
        if (
          typeof args[0] !== "string" ||
          !args[0].endsWith("/api/ai/document-writer")
        )
          return fetch(...args);
        window.aiWriterFixture.request = JSON.parse(String(args[1]?.body));
        return new Response(
          new ReadableStream<Uint8Array>({
            start(controller) {
              window.aiWriterFixture.controller = controller;
              args[1]?.signal?.addEventListener(
                "abort",
                () => {
                  try {
                    controller.close();
                  } catch {
                    /* Already completed. */
                  }
                },
                { once: true },
              );
            },
          }),
          {
            headers: {
              "content-type": "text/event-stream",
              "x-vercel-ai-ui-message-stream": "v1",
            },
          },
        );
      };
    });
    await page.goto(`${home}/journal/${date}`);
    const editor = journalEditor(page, date);
    await editor.fill("Keep original ending");
    await expect(saveStatus(page)).toContainText("Saved", {
      timeout: 60_000,
    });
    const toggle = page.getByRole("button", {
      exact: true,
      name: "Toggle Chat Sidebar",
    });
    if (await toggle.isVisible()) await toggle.click();
    // The writer asks for the whole line, or for the word in the middle of it.
    await editor.press("Home");
    if (mode === "blocks") await page.keyboard.press("Shift+End");
    else {
      for (let index = 0; index < "Keep ".length; index++)
        await page.keyboard.press("ArrowRight");
      for (let index = 0; index < "original".length; index++)
        await page.keyboard.press("Shift+ArrowRight");
    }
    await expectSelected(
      page,
      mode === "blocks" ? "Keep original ending" : "original",
    );
    await assistantWrites(page);
    const composer = page
      .getByPlaceholder("Ask anything...")
      .filter({ visible: true });
    await composer.fill("Improve this writing");
    await composer.press("Enter");
    await page.waitForFunction(() =>
      Boolean(window.aiWriterFixture.controller),
    );
    const id = await page.evaluate(
      () => window.aiWriterFixture.request?.blocks[0]?.id,
    );
    if (!id) throw new Error("Missing writer target");
    const operations: DocumentOperation[] =
      mode === "blocks"
        ? [
            {
              data: {
                content: "Ingredients",
                props: { level: 2 },
                type: "heading",
              },
              id,
              type: "update",
            },
            {
              afterId: id,
              block: {
                content: "Chicken",
                id: "8cce33a2-d8d9-4b09-a2bc-000000000001",
                type: "bulletListItem",
              },
              parentId: null,
              type: "insert",
            },
            {
              afterId: "8cce33a2-d8d9-4b09-a2bc-000000000001",
              block: {
                content: "Chipotle",
                id: "8cce33a2-d8d9-4b09-a2bc-000000000002",
                type: "bulletListItem",
              },
              parentId: null,
              type: "insert",
            },
            {
              afterId: "8cce33a2-d8d9-4b09-a2bc-000000000002",
              block: {
                content: "cook()",
                id: "8cce33a2-d8d9-4b09-a2bc-000000000003",
                props: { language: "text" },
                type: "codeBlock",
              },
              parentId: null,
              type: "insert",
            },
          ]
        : [
            {
              data: { content: "improved", type: "paragraph" },
              id,
              type: "update",
            },
          ];
    const send = async (value: object) =>
      page.evaluate((chunk) => {
        window.aiWriterFixture.controller?.enqueue(
          new TextEncoder().encode(`data: ${JSON.stringify(chunk)}\n\n`),
        );
      }, value);
    await send({
      data: { operations, status: "generating" },
      transient: true,
      type: "data-document-edit",
    });
    // The draft takes the place of the entry, which can't be edited meanwhile.
    const writing = page.getByRole("region", { name: "AI writing" });
    await expect(writing.getByRole("status")).toContainText("Writing…");
    const draft = editor;
    await expect(draft).toHaveCount(1);
    await expect(draft).toHaveAttribute("aria-readonly", "true");
    if (mode === "blocks") {
      await expect(
        draft.getByRole("heading", { name: "Ingredients" }),
      ).toBeVisible();
      await expect(lines(draft).filter({ hasText: /^Chi/ })).toHaveCount(2);
      expect((await outline(draft)).slice(1, 3)).toEqual([
        "• Chicken",
        "• Chipotle",
      ]);
      await expect(draft.locator("pre")).toContainText("cook()");
      // Follow a long generated tail, yield to a real wheel gesture, then resume.
      let previousId = "8cce33a2-d8d9-4b09-a2bc-000000000003";
      for (let index = 0; index < 35; index++) {
        const lineId = `8cce33a2-d8d9-4b09-a2bc-${String(index + 100).padStart(12, "0")}`;
        operations.push({
          afterId: previousId,
          block: {
            content: `Generated paragraph ${index}`,
            id: lineId,
            type: "paragraph",
          },
          parentId: null,
          type: "insert",
        });
        previousId = lineId;
      }
      await send({
        data: { operations, status: "generating" },
        transient: true,
        type: "data-document-edit",
      });
      await expect(
        draft.getByText("Generated paragraph 34", { exact: true }),
      ).toBeInViewport();
      await draft.evaluate((root) => {
        let viewport = root.parentElement;
        while (
          viewport &&
          !/auto|scroll/.test(getComputedStyle(viewport).overflowY)
        )
          viewport = viewport.parentElement;
        viewport?.setAttribute("data-test-writing-viewport", "");
      });
      const viewport = page.locator("[data-test-writing-viewport]");
      const followed = await viewport.evaluate((node) => node.scrollTop);
      await viewport.hover({ position: { x: 120, y: 100 } });
      await page.mouse.wheel(0, -800);
      const follow = page.getByRole("button", {
        exact: true,
        name: "Follow writing",
      });
      await expect(follow).toBeVisible();
      await expect
        .poll(() => viewport.evaluate((node) => node.scrollTop))
        .toBeLessThan(followed - 500);
      const top = await viewport.evaluate((node) => node.scrollTop);
      const last = draft.getByText("Final generated paragraph");
      const lastId = "8cce33a2-d8d9-4b09-a2bc-000000000999";
      operations.push({
        afterId: previousId,
        block: {
          content: "Final generated paragraph",
          id: lastId,
          type: "paragraph",
        },
        parentId: null,
        type: "insert",
      });
      await send({
        data: { operations, status: "generating" },
        transient: true,
        type: "data-document-edit",
      });
      await expect(last).toHaveCount(1);
      expect(await viewport.evaluate((node) => node.scrollTop)).toBeCloseTo(
        top,
        0,
      );
      await follow.click();
      await expect(last).toBeInViewport();
    } else {
      await expect(draft).toContainText("Keep improved ending");
      // The draft stays while the assistant corrects or checks it.
      for (const [status, label] of [
        ["correcting", "Revising…"],
        ["checking", "Checking…"],
      ]) {
        await send({
          data: { status },
          transient: true,
          type: "data-document-edit",
        });
        await expect(writing.getByRole("status")).toContainText(label ?? "");
        await expect(draft).toContainText("Keep improved ending");
      }
    }
    // Nobody can type into the entry while the assistant writes.
    await draft.click();
    await page.keyboard.type("MUST NOT APPEAR");
    await expect(draft).not.toContainText("MUST NOT APPEAR");
    await expect(saveStatus(page)).toContainText("Saved");
    await expect
      .poll(async () => (await savedBlocks(page, date)).map(textOf))
      .toEqual(["Keep original ending"]);
    if (mode === "overlap") {
      const peer = await page.context().newPage();
      try {
        await peer.goto(`${home}/journal/${date}`);
        const other = journalEditor(peer, date);
        await expect(other).toHaveText("Keep original ending");
        await other.fill("New writing from the other tab");
        // The badge stays, to say why the assistant stopped.
        await expect(
          page.getByRole("button", { exact: true, name: "Stop AI writing" }),
        ).toHaveCount(0);
        await expect(writing.getByRole("status")).toContainText(
          "The target changed. Retry using your latest text.",
        );
        await expect(editor).toBeEditable();
        await expect(editor).toHaveText("New writing from the other tab");
        await expect(
          page
            .getByText("The target changed. Retry using your latest text.", {
              exact: true,
            })
            .first(),
        ).toBeVisible();
      } finally {
        await peer.close();
      }
    } else if (mode === "cancel") {
      await page
        .getByRole("button", { exact: true, name: "Stop AI writing" })
        .click();
      await expect(writing).toHaveCount(0);
      await expect(editor).toBeEditable();
      await expect(lines(editor)).toHaveText("Keep original ending");
    } else {
      await send({
        data: { operations, status: "generated" },
        type: "data-document-edit",
      });
      // A terminal finish must apply even if the server keeps the stream open for usage accounting.
      await send({ finishReason: "stop", type: "finish" });
      await expect(writing).toHaveCount(0);
      await expect(editor).toBeEditable();
      if (mode === "blocks")
        await expect(lines(editor).filter({ hasText: /^Chi/ })).toHaveCount(2);
      else await expect(lines(editor)).toHaveText("Keep improved ending");
      await expect(
        page.getByRole("button", { exact: true, name: "Cancel generation" }),
      ).toHaveCount(0);
      await expect(page.getByText("Running", { exact: true })).toHaveCount(0);
      await expect(saveStatus(page)).toContainText("Saved", {
        timeout: 60_000,
      });
      await editor.focus();
      await editor.press("ControlOrMeta+z");
      await expect(lines(editor)).toHaveText("Keep original ending");
    }
    await expect(saveStatus(page)).toContainText("Saved", {
      timeout: 60_000,
    });
    await page.reload();
    await expect(lines(editor)).toHaveText(
      mode === "overlap"
        ? "New writing from the other tab"
        : "Keep original ending",
    );
  });
