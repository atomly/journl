import { Extension } from "@tiptap/core";
import { Fragment, Slice } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import { normalizePastedHTML } from "../serialization/html-paste";
import { blockForElement } from "../serialization/html-read";
import { markdownClipboard } from "../serialization/markdown-paste";
import { acceptsPastedContent } from "../serialization/tiptap";
import type { DocumentDefinition } from "../spec/types";
import { definitionOf } from "./compile";
import type { IdFactory } from "./identity";

/**
 * The text of a paste that this editor copied from one block of code. Its plain
 * text has a fence around it, so that other apps can see that it is code.
 */
function copiedCode(data: DataTransfer | null, definition: DocumentDefinition) {
  const template = document.createElement("template");
  template.innerHTML = data?.getData("text/html") ?? "";
  const [body, ...others] = template.content.querySelectorAll(
    "[data-better-editor-body]",
  );
  if (!body || others.length) return;
  const isCode = blockForElement(definition, body)?.content === "text";
  return isCode ? body.textContent : undefined;
}

/** One paste boundary: rich HTML uses ProseMirror, plain structured text uses
 * CommonMark. Closing owned slices prevents the first list item losing its type
 * when ProseMirror fits the paste into an existing paragraph. */
export function clipboardPasteExtension(createId: IdFactory) {
  return Extension.create({
    addProseMirrorPlugins() {
      const definition = definitionOf(this.editor.schema);
      return [
        new Plugin({
          filterTransaction(transaction) {
            if (!transaction.docChanged) return true;
            const event = transaction.getMeta("uiEvent");
            if (
              !transaction.getMeta("paste") &&
              event !== "paste" &&
              event !== "drop"
            )
              return true;
            // Reject incompatible content before it can enter shared state.
            return acceptsPastedContent(transaction.before, transaction.doc);
          },
          props: {
            clipboardTextParser: (text, context) =>
              markdownClipboard(text, context, createId),
            handlePaste: ({ dispatch, state }, { clipboardData }) => {
              if (!state.selection.$from.parent.type.spec.code) return false;
              const code = copiedCode(clipboardData, definition);
              if (!code) return false;
              const text = Fragment.from(state.schema.text(code));
              dispatch(
                state.tr
                  .replaceSelection(new Slice(text, 0, 0))
                  .setMeta("paste", true)
                  .scrollIntoView(),
              );
              return true;
            },
            transformPasted: (slice, _view, plain) =>
              plain &&
              slice.content.firstChild?.type.name === "betterEditorBlock"
                ? new Slice(slice.content, 0, 0)
                : slice,
            transformPastedHTML: (html) =>
              normalizePastedHTML(html, definition, createId),
          },
        }),
      ];
    },
    name: "better-editor-clipboard-paste",
    // Before the handler in `identity.ts`, which takes every paste.
    priority: 110,
  });
}
