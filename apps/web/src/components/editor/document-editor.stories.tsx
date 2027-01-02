import "./document-editor.css";
import "./reference.css";
import { createEditorId } from "@acme/better-editor/engine/id";
import { placeholderExtension } from "@acme/better-editor/engine/placeholder";
import { BlockMarquee } from "@acme/better-editor/ui/block-marquee";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { SlashMenu } from "@acme/better-editor/ui/slash-menu";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { noteCommands } from "./block-commands";
import { blockViews } from "./block-views";
import { ReferenceViews, useReferenceViews } from "./reference-views";

const text = (content: string): DocumentBlock => ({
  content,
  id: createEditorId(),
  type: "paragraph",
});

const heading = (level: 1 | 2 | 3, content: string): DocumentBlock => ({
  content,
  id: createEditorId(),
  props: { level },
  type: "heading",
});

function Note({
  blocks,
  placeholder,
  readOnly = false,
}: {
  blocks: DocumentBlock[];
  placeholder?: string;
  readOnly?: boolean;
}) {
  const views = useReferenceViews();
  const [extensions] = useState(() => [
    views.extension,
    ...blockViews(),
    placeholderExtension.configure({
      emptyDocument: () => placeholder,
    }),
  ]);
  const { editor } = useEditor({
    definition: journlDocument,
    editable: !readOnly,
    extensions,
    initialBlocks: blocks,
  });
  return (
    <BlockMarquee className="p-8">
      <EditorRoot
        editor={editor}
        className="journl-document-editor mx-auto max-w-2xl"
      >
        <EditorContent />
        <ReferenceViews store={views} />
        <SlashMenu
          className="w-72 max-w-[calc(100vw-1rem)]"
          items={noteCommands}
        />
      </EditorRoot>
    </BlockMarquee>
  );
}

const meta = preview.meta({
  component: Note,
  parameters: {
    docs: {
      description: {
        component:
          "The blocks of a note, and what helps to write them. It can be edited.",
      },
    },
  },
  tags: ["ai-generated"],
});

const dark = { globals: { theme: "dark" } };
const phone = { globals: { viewport: { value: "mobile" } } };

/** Drag from the margin beside one text to another one. */
async function dragFromMargin(
  canvasElement: HTMLElement,
  start = "Book the ferry",
  end = "Ask Ana about the keys",
) {
  const canvas = within(canvasElement);
  const first = await canvas.findByText(start);
  const page = canvasElement.querySelector("section")?.parentElement;
  if (!page) throw new Error("The note is not on screen");
  const from = first.getBoundingClientRect();
  const to = canvas.getByText(end).getBoundingClientRect();
  await userEvent.pointer([
    {
      coords: { clientX: from.right + 12, clientY: from.top + 5 },
      keys: "[MouseLeft>]",
      target: page,
    },
    { coords: { clientX: to.left + 40, clientY: to.top + 5 } },
  ]);
  return {
    release: () => userEvent.pointer([{ keys: "[/MouseLeft]", target: page }]),
    selected: () => canvasElement.querySelectorAll("[data-selected]"),
  };
}

/** Drag from the blank space around the text to select whole blocks. */
export const SelectBlocks = meta.story({
  args: {
    blocks: [
      text("Book the ferry"),
      text("Ask Ana about the keys"),
      text("Water the plants"),
    ],
  },
  play: async ({ canvasElement }) => {
    const { release, selected } = await dragFromMargin(canvasElement);
    await waitFor(() => expect(selected()).toHaveLength(2));
    await release();
  },
});

/** Nobody can change these blocks, so a drag selects no blocks either. */
export const ReadOnly = SelectBlocks.extend({
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const { release, selected } = await dragFromMargin(canvasElement);
    await new Promise(requestAnimationFrame);
    await expect(document.querySelector(".better-editor-marquee")).toBeNull();
    await expect(selected()).toHaveLength(0);
    await release();
  },
});

/** An empty note says what to do with it. */
export const EmptyNote = meta.story({
  args: { blocks: [text("")] },
  play: async ({ canvas }) => {
    const editor = await canvas.findByRole("textbox");
    await expect(editor.querySelector("[data-placeholder]")).toHaveAttribute(
      "data-placeholder",
      "Type text or / for commands",
    );
  },
});

/** An app can say something else in a note that has nothing in it yet. */
export const EmptyJournalDay = meta.story({
  args: { blocks: [text("")], placeholder: "Start writing" },
  play: async ({ canvas }) => {
    const editor = await canvas.findByRole("textbox");
    await expect(editor.querySelector("[data-placeholder]")).toHaveAttribute(
      "data-placeholder",
      "Start writing",
    );
  },
});

/** The menu that opens after typing `/`. */
export const SlashCommands = meta.story({
  args: { blocks: [text("")] },
  parameters: {
    a11y: {
      // The keys go to the editor, which moves and scrolls this list. The rule
      // only knows that pattern from comboboxes.
      config: {
        rules: [{ enabled: false, id: "scrollable-region-focusable" }],
      },
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("textbox"));
    await userEvent.keyboard("/");
    const menu = await within(canvasElement.ownerDocument.body).findByRole(
      "listbox",
      { name: "Block commands" },
    );
    const toggles = within(menu).getByRole("group", { name: "Toggles" });
    // The toggle list, and toggle headings 1 to 3.
    await expect(within(toggles).getAllByRole("option")).toHaveLength(4);
  },
});

/** A remark that stands out from the text around it, with more blocks inside. */
export const Callout = meta.story({
  args: {
    blocks: [
      text("The ferry leaves from pier 4."),
      {
        children: [
          text("The gate closes on time."),
          {
            content: "Tickets are in the blue folder",
            id: createEditorId(),
            type: "bulletListItem",
          },
        ],
        content: "Be there 30 minutes early.",
        id: createEditorId(),
        type: "callout",
      },
      text("The way back is on Sunday."),
    ],
  },
  play: async ({ canvas }) => {
    const remark = await canvas.findByText("Be there 30 minutes early.");
    const box = remark.closest('[data-block-type="callout"]');
    await expect(box).toBeVisible();
    await expect(box).toContainElement(
      canvas.getByText("Tickets are in the blue folder"),
    );
  },
});

/** The color of a callout fills its whole box. */
export const ColoredCallout = meta.story({
  args: {
    blocks: [
      {
        children: [text("The gate closes on time.")],
        content: "Be there 30 minutes early.",
        id: createEditorId(),
        props: { backgroundColor: "blue" },
        type: "callout",
      },
    ],
  },
});

/** Lists the headings of the note. A click leads to one. */
export const TableOfContents = meta.story({
  args: {
    blocks: [
      { id: createEditorId(), type: "tableOfContents" },
      heading(1, "Moving house"),
      text("Everything for the move in March."),
      heading(2, "Rooms"),
      heading(3, "Kitchen"),
      text("Two boxes of plates."),
      heading(3, "Bedroom"),
      heading(2, "Costs"),
      text("The van is the largest one."),
    ],
  },
  play: async ({ canvas }) => {
    const contents = await canvas.findByRole("navigation", {
      name: "Table of contents",
    });
    await expect(
      within(contents)
        .getAllByRole("button")
        .map((row) => row.textContent),
    ).toEqual(["Moving house", "Rooms", "Kitchen", "Bedroom", "Costs"]);
  },
});

const cell = (content: string) => ({ content, type: "tableCell" as const });

/** One color covers each selected block, whatever is drawn inside it. */
export const SelectedCodeAndTable = meta.story({
  args: {
    blocks: [
      text("Before"),
      { content: "let beans = 12;", id: createEditorId(), type: "codeBlock" },
      {
        content: {
          rows: [
            { cells: [cell("Bed"), cell("Beans")] },
            { cells: [cell("North"), cell("Twelve")] },
          ],
          type: "tableContent",
        },
        id: createEditorId(),
        type: "table",
      },
      text("After"),
    ],
  },
  play: async ({ canvasElement }) => {
    const { release, selected } = await dragFromMargin(
      canvasElement,
      "Before",
      "Twelve",
    );
    await waitFor(() =>
      expect(
        [...selected()].map((block) => block.getAttribute("data-block-type")),
      ).toEqual(["paragraph", "codeBlock", "table"]),
    );
    await release();
    for (const block of selected()) {
      const color = getComputedStyle(block, "::before");
      await expect(color.backgroundColor).not.toBe("rgba(0, 0, 0, 0)");
      await expect(Number.parseFloat(color.height)).toBeCloseTo(
        block.getBoundingClientRect().height,
        0,
      );
    }
  },
});

export const DarkEmptyNote = EmptyNote.extend(dark);
export const DarkSlashCommands = SlashCommands.extend(dark);
export const DarkSelectedCodeAndTable = SelectedCodeAndTable.extend(dark);
export const DarkCallout = Callout.extend(dark);
export const PhoneCallout = Callout.extend(phone);
export const DarkTableOfContents = TableOfContents.extend(dark);
export const PhoneTableOfContents = TableOfContents.extend(phone);
