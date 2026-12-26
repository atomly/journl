import "./document-editor.css";
import "./reference.css";
import { createEditorId } from "@acme/better-editor/engine/id";
import { BlockMarquee } from "@acme/better-editor/ui/block-marquee";
import { blockPresentationExtensions } from "@acme/better-editor/ui/block-presentation";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import type { DocumentBlock } from "@acme/document";
import { journlDocument } from "@acme/document/definition";
import { useState } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { ReferenceViews, useReferenceViews } from "./reference-views";

const text = (content: string): DocumentBlock => ({
  content,
  id: createEditorId(),
  type: "paragraph",
});

function Note({
  blocks,
  readOnly = false,
}: {
  blocks: DocumentBlock[];
  readOnly?: boolean;
}) {
  const views = useReferenceViews();
  const [extensions] = useState(() => [
    views.extension,
    ...blockPresentationExtensions(),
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

/** Drag from the margin beside "Book the ferry" to the next line. */
async function dragFromMargin(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const first = await canvas.findByText("Book the ferry");
  const page = canvasElement.querySelector("section")?.parentElement;
  if (!page) throw new Error("The note is not on screen");
  const from = first.getBoundingClientRect();
  const to = canvas.getByText("Ask Ana about the keys").getBoundingClientRect();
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
    selected: () => canvasElement.querySelectorAll("[data-block-selected]"),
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
