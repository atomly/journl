import { onTestFinished } from "vitest";
import { type Locator, page } from "vitest/browser";
import { createEditor } from "../engine/editor";
import { type DocumentBlock, testDocument } from "./contract";
import "../ui/editor.css";

/**
 * Show a note to write in, until the test ends. It has the focus. For
 * `*.keys.spec.ts`.
 */
export async function openNote(
  initialBlocks: DocumentBlock[],
): Promise<Locator> {
  const element = document.createElement("div");
  document.body.append(element);
  const editor = createEditor({
    attributes: {
      "aria-label": "Note",
      class: "better-editor-tiptap",
      role: "textbox",
    },
    definition: testDocument,
    element,
    initialBlocks,
  });
  onTestFinished(() => {
    editor.destroy();
    element.remove();
  });
  // ProseMirror writes its cursor into the page 20 ms after the focus, and the
  // editor reads the newer one of the browser just before (`keepPress`). A key
  // between the two would act on the old line. Timers of the same length run in
  // the order in which they were set, so this one ends after both.
  editor.view.dom.focus();
  await new Promise((resolve) => setTimeout(resolve, 20));
  return page.getByRole("textbox", { name: "Note" });
}

/** The text of each line, from top to bottom. */
export const linesOf = (note: Locator) =>
  Array.from(
    note.element().querySelectorAll("[data-better-editor-body]"),
    (line) => line.textContent,
  );
