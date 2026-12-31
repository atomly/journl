import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { onTestFinished } from "vitest";
import { type Locator, page } from "vitest/browser";
import { createEditor } from "../engine/editor";
import { createEditorId } from "../engine/id";
import { BlockMarquee } from "../ui/block-marquee";
import { EditorContent } from "../ui/editor-content";
import { EditorRoot } from "../ui/editor-root";
import { focusEmptyEditor } from "../ui/focus-empty-editor";
import { TableMenuItems } from "../ui/table-controls";
import { TableControls } from "../ui/table-controls-root";
import { type DocumentBlock, parseBlock, testDocument } from "./contract";

type Details = {
  children?: DocumentBlock[];
  props?: Record<string, unknown>;
};

export const block = (type: string, content?: unknown, details?: Details) =>
  parseBlock({ content, id: createEditorId(), type, ...details });

export const text = (content: string, children?: DocumentBlock[]) =>
  block("paragraph", content, { children });

/**
 * Show a note to write in, until the test ends. It is on a page with empty room
 * below and beside the note, as in an app. For `*.keys.spec.ts`.
 */
export async function openNote(blocks: DocumentBlock[]): Promise<Locator> {
  return (await mountNote(blocks)).note;
}

/** Like `openNote`, for a test that also changes the note from elsewhere. */
export async function mountNote(initialBlocks: DocumentBlock[], name = "Note") {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({
    attributes: {
      "aria-label": name,
      class: "better-editor-tiptap",
      role: "textbox",
      style: "min-height: 8rem",
    },
    definition: testDocument,
    element: document.createElement("div"),
    initialBlocks,
  });
  const root = createRoot(element);
  flushSync(() =>
    root.render(
      <BlockMarquee
        aria-label="Page"
        onPointerDown={(event) => focusEmptyEditor(event, editor)}
        role="region"
        style={{ paddingBottom: "10rem", paddingRight: "5rem" }}
      >
        <EditorRoot editor={editor}>
          <EditorContent />
          <TableControls
            renderMenu={(table) => <TableMenuItems {...table} />}
          />
        </EditorRoot>
      </BlockMarquee>,
    ),
  );
  onTestFinished(() => {
    root.unmount();
    editor.destroy();
    element.remove();
  });
  // ProseMirror writes its cursor into the page 20 ms after the focus, and the
  // editor reads the newer one of the browser just before (`keepPress`). A key
  // between the two would act on the old line. Timers of the same length run in
  // the order in which they were set, so this one ends after both.
  editor.view.dom.focus();
  await new Promise((resolve) => setTimeout(resolve, 20));
  return { editor, note: page.getByRole("textbox", { name }) };
}

type ClickOptions = Parameters<Locator["click"]>[0];

/**
 * Click for as long as a person holds the button. A faster click can hide a
 * fault: some work starts when the button goes down, and some when it goes up.
 */
export const click = (target: Locator, options?: ClickOptions) =>
  target.click({ delay: 100, ...options });

/** The page around the note, with its empty room. */
export const pageAround = () => page.getByRole("region", { name: "Page" });

/**
 * The lines from top to bottom, with two spaces for each level that they are
 * indented.
 *
 * @example `["Shopping", "  Milk", "---", "a cell | the next cell"]`
 */
export function linesOf(note: Locator): string[] {
  const lines = note.element().querySelectorAll("[data-better-editor-body]");
  return Array.from(lines, (line) => {
    let text = line.textContent;
    if (line.querySelector("hr")) text = "---";
    const cells = Array.from(line.querySelectorAll("td, th"));
    if (cells.length) text = cells.map((cell) => cell.textContent).join(" | ");
    let indent = "";
    let around = line.closest("[data-better-editor-children]");
    while (around) {
      indent += "  ";
      around =
        around.parentElement?.closest("[data-better-editor-children]") ?? null;
    }
    return indent + text;
  });
}
