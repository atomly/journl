import { testDocumentNode as toTiptapDocument } from "../testing/extensions";
// @vitest-environment jsdom

import { Editor } from "@tiptap/core";
import type { PointerEvent } from "react";
import { afterEach, expect, test, vi } from "vitest";

import { testDocumentExtensions } from "../testing/extensions";
import { focusEmptyEditor } from "./focus-empty-editor";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.replaceChildren();
});

/** Press something in the area around an editor. Reports if writing started. */
function press(markup: string, content = "", init: Partial<PointerEvent> = {}) {
  const editor = new Editor({
    content: toTiptapDocument([
      { content, id: "a", type: "paragraph" },
    ]).toJSON(),
    extensions: testDocumentExtensions(),
  });
  editors.push(editor);
  const focus = vi.spyOn(editor.view, "focus");
  vi.spyOn(window, "requestAnimationFrame").mockImplementation((run) => {
    run(0);
    return 0;
  });
  document.body.innerHTML = markup;
  const target = document.querySelector("[data-target]");
  focusEmptyEditor(
    {
      button: 0,
      defaultPrevented: false,
      isPrimary: true,
      target,
      ...init,
    } as PointerEvent,
    editor,
    "[data-links]",
  );
  return focus.mock.calls.length > 0;
}

test("pressing the blank space around an empty editor starts writing", () => {
  expect(press("<div data-target></div>")).toBe(true);
});

test("other presses are left alone", () => {
  expect(press("<button><i data-target></i></button>")).toBe(false);
  expect(press("<div data-links><p data-target></p></div>")).toBe(false);
  expect(press("<div data-target></div>", "Written")).toBe(false);
  expect(press("<div data-target></div>", "", { button: 2 })).toBe(false);
  expect(press("<div data-target></div>", "", { isPrimary: false })).toBe(
    false,
  );
});
