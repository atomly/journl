import "./document-editor.css";
import { EditorContent } from "@acme/better-editor/ui/editor-content";
import { EditorRoot } from "@acme/better-editor/ui/editor-root";
import { useEditor } from "@acme/better-editor/ui/use-editor";
import { journlDocument } from "@acme/document/definition";
import { expect, screen, waitFor, within } from "storybook/test";
import preview from "../../../.storybook/preview";
import { DocumentToolbar } from "./document-toolbar";

const ADDRESS =
  "https://example.com/garden/spring/seed-list-for-the-balcony-and-the-roof";

/** A line with a link, and the controls that belong to it. */
function Note({ phone = false }: { phone?: boolean }) {
  const { editor } = useEditor({
    definition: journlDocument,
    initialBlocks: [
      {
        content: [
          { styles: {}, text: "Order from ", type: "text" },
          {
            content: [{ styles: {}, text: "the seed list", type: "text" }],
            href: ADDRESS,
            type: "link",
          },
          { styles: {}, text: " before the shop closes.", type: "text" },
        ],
        id: "sentence",
        type: "paragraph",
      },
      { content: "", id: "end", type: "paragraph" },
    ],
  });
  return (
    <EditorRoot editor={editor} className="journl-document-editor">
      {editor && (
        <DocumentToolbar
          editor={editor}
          insertReference={() => {}}
          mode={phone ? "inline" : "floating"}
          visibility={phone ? "always" : "selection"}
        />
      )}
      <EditorContent editor={editor} className="better-editor-tiptap-host" />
    </EditorRoot>
  );
}

const meta = preview.meta({
  component: Note,
  parameters: {
    // Base UI puts these at the ends of an open popup on purpose. They catch the
    // Tab key, so they can have the focus and are hidden from screen readers.
    a11y: { context: { exclude: ["[data-base-ui-focus-guard]"] } },
  },
});

const dark = { globals: { theme: "dark" } };

/** A simulated click doesn't put the cursor in the text, as a real one does. */
async function clickLink(link: HTMLElement) {
  link.closest<HTMLElement>("[contenteditable]")?.focus();
  const heard = new Promise((resolve) =>
    document.addEventListener("selectionchange", resolve, { once: true }),
  );
  getSelection()?.collapse(link.firstChild, 5);
  await heard;
  link.click();
}

const openPopup = async () => within(await screen.findByRole("dialog"));

/** A click on a link, on a computer. */
export const Card = meta.story({
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    const card = await openPopup();
    await expect(card.getByRole("link")).toHaveAttribute("href", ADDRESS);
    await expect(screen.queryByRole("toolbar")).toBeNull();
    await waitFor(() => expect(screen.getByRole("dialog")).toBeVisible());
  },
});
export const CardDark = Card.extend(dark);

/** “Edit” in the card. What is typed here is in the text at once. */
export const Form = meta.story({
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    await userEvent.click(
      (await openPopup()).getByRole("button", { name: "Edit" }),
    );
    const text = await screen.findByLabelText("Link text");
    await userEvent.clear(text);
    await userEvent.type(text, "our seed list");
    await expect(canvas.getByRole("link")).toHaveTextContent("our seed list");
  },
});
export const FormDark = Form.extend(dark);

/** An address that a link can't have. The link keeps the one it had. */
export const FormWithMessage = meta.story({
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    await userEvent.click(
      (await openPopup()).getByRole("button", { name: "Edit" }),
    );
    const address = await screen.findByLabelText("Link URL");
    await userEvent.clear(address);
    await userEvent.type(address, "example");
    await expect(screen.queryByRole("alert")).toBeNull();
    await userEvent.click(screen.getByLabelText("Link text"));
    await expect(await screen.findByRole("alert")).toBeVisible();
    await expect(address).toBeInvalid();
    await expect(canvas.getByRole("link")).toHaveAttribute("href", ADDRESS);
  },
});
export const FormWithMessageDark = FormWithMessage.extend(dark);

/** A phone has the actions of a link first in its toolbar. */
export const OnPhone = meta.story({
  args: { phone: true },
  globals: { viewport: { value: "mobile" } },
  play: async ({ canvas, userEvent }) => {
    await clickLink(await canvas.findByRole("link"));
    const edit = await canvas.findByRole("button", { name: "Edit link" });
    await expect(canvas.getAllByRole("button")[0]).toBe(edit);
    await expect(screen.queryByRole("dialog")).toBeNull();
  },
});
export const OnPhoneDark = OnPhone.extend(dark);
