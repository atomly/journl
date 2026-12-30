import "./document-editor.css";
import { BlockHandle } from "@acme/better-editor/ui/block-handle";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { journlDocument } from "@acme/document/definition";
import { expect, screen, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { BlockMenuContent } from "./document-toolbar";
import { ReferenceViews, useReferenceViews } from "./reference-views";

/** The first block of a note, with its handle. */
function Note({ kind = "text" }: { kind?: "card" | "table" | "text" }) {
  const cell = (content: string) => ({ content, type: "tableCell" as const });
  const views = useReferenceViews();
  const { editor } = useEditor({
    definition: journlDocument,
    extensions: [views.extension],
    initialBlocks: [
      {
        card: {
          id: "first",
          props: {
            blockId: "",
            documentId: "",
            label: "The seed list",
            resolutionToken: "",
            targetKind: "external" as const,
            url: "https://example.com/seeds",
            version: 1 as const,
          },
          type: "referenceCard" as const,
        },
        table: {
          content: {
            rows: [
              { cells: [cell("Tea"), cell("2 bags")] },
              { cells: [cell("Bread"), cell("1 loaf")] },
            ],
            type: "tableContent" as const,
          },
          id: "first",
          type: "table" as const,
        },
        text: {
          content: "Pack the tent and the map.",
          id: "first",
          type: "paragraph" as const,
        },
      }[kind],
      {
        content: "We take the early train on Friday.",
        id: "second",
        type: "paragraph",
      },
    ],
  });
  return (
    <EditorRoot editor={editor} className="journl-document-editor pl-12">
      <EditorContent editor={editor} className="better-editor-tiptap-host" />
      <ReferenceViews store={views} />
      {editor && (
        <BlockHandle
          editor={editor}
          renderMenu={() => (
            <BlockMenuContent
              editor={editor}
              services={{ getBlockUrl: (id) => `https://example.com/#${id}` }}
            />
          )}
        />
      )}
    </EditorRoot>
  );
}

const meta = preview.meta({
  component: Note,
  globals: { viewport: { value: "mobile" } },
  parameters: {
    // Base UI puts these at the ends of an open popup on purpose. They catch the
    // Tab key, so they can have the focus and are hidden from screen readers.
    a11y: { context: { exclude: ["[data-base-ui-focus-guard]"] } },
  },
});

const dark = { globals: { theme: "dark", viewport: { value: "mobile" } } };

/** Open the bar of the block with the cursor, or of the one pointed at. */
async function openBar(
  canvas: ReturnType<typeof within>,
  point?: () => Promise<void>,
) {
  (await canvas.findByRole("textbox")).focus();
  await point?.();
  // This opens it with the keyboard, because a story has no finger.
  (await canvas.findByRole("button", { name: "Block actions" })).click();
  const dialog = await screen.findByRole("dialog", { name: "Block actions" });
  await waitFor(() => expect(dialog).toBeVisible());
  return within(dialog);
}

/** What a tap on the handle of a block opens on a phone. */
export const Actions = meta.story({
  play: async ({ canvas }) => {
    const bar = await openBar(canvas);
    await expect(bar.getByRole("button", { name: "Undo" })).toBeVisible();
  },
});
export const ActionsDark = Actions.extend(dark);

/** The types that a block can turn into, and the one that it is. */
export const TurnInto = meta.story({
  play: async ({ canvas, userEvent }) => {
    const bar = await openBar(canvas);
    await userEvent.click(bar.getByRole("button", { name: "Turn into" }));
    await expect(
      await bar.findByRole("button", { name: "Text", pressed: true }),
    ).toBeVisible();
  },
});
export const TurnIntoDark = TurnInto.extend(dark);

/** The block has no tint now, so its colors look as they are. */
export const Color = meta.story({
  play: async ({ canvas, userEvent }) => {
    const bar = await openBar(canvas);
    await userEvent.click(bar.getByRole("button", { name: "Color" }));
    await userEvent.click(
      await bar.findByRole("button", { name: "Text blue" }),
    );
    await expect(
      bar.getByRole("button", { name: "Text blue", pressed: true }),
    ).toBeVisible();
  },
});
export const ColorDark = Color.extend(dark);

/** A table has a button of its own above the rows. */
export const ForTable = meta.story({
  args: { kind: "table" },
  play: async ({ canvas }) => {
    const bar = await openBar(canvas);
    await expect(bar.getByRole("button", { name: "Table" })).toBeVisible();
  },
});
export const ForTableDark = ForTable.extend(dark);

/** What a table can do. */
export const TableActions = meta.story({
  args: { kind: "table" },
  play: async ({ canvas, userEvent }) => {
    const bar = await openBar(canvas);
    await userEvent.click(bar.getByRole("button", { name: "Table" }));
    await expect(await bar.findByRole("group", { name: "Rows" })).toBeVisible();
  },
});
export const TableActionsDark = TableActions.extend(dark);

/** How a card can look instead. */
export const DisplayAs = meta.story({
  args: { kind: "card" },
  play: async ({ canvas, userEvent }) => {
    const card = await canvas.findByRole("article");
    const bar = await openBar(canvas, () => userEvent.hover(card));
    await userEvent.click(bar.getByRole("button", { name: "Display as" }));
    await expect(
      await bar.findByRole("button", { name: "Card", pressed: true }),
    ).toBeVisible();
  },
});
export const DisplayAsDark = DisplayAs.extend(dark);
