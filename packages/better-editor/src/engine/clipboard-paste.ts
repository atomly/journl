import { Extension } from "@tiptap/core";
import { Fragment, type Schema, Slice } from "@tiptap/pm/model";
import { type EditorState, Plugin, TextSelection } from "@tiptap/pm/state";
import { normalizePastedHTML } from "../serialization/html-paste";
import { blockForElement } from "../serialization/html-read";
import { markdownClipboard } from "../serialization/markdown-paste";
import { acceptsPastedContent } from "../serialization/tiptap";
import type { DocumentDefinition } from "../spec/types";
import { setTextMark } from "./commands";
import { definitionOf } from "./compile";
import type { IdFactory } from "./identity";
import { asOneStep } from "./undo-step";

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

/** Whether these are words that one pasted address can link. */
function canLink({ schema, selection }: EditorState) {
  const { $from, $to, empty } = selection;
  const { link } = schema.marks;
  return (
    link &&
    selection instanceof TextSelection &&
    !empty &&
    $from.sameParent($to) &&
    !$from.parent.type.spec.code &&
    $from.parent.type.allowsMarkType(link)
  );
}

/** Anything else that is pasted takes the place of the words. */
const isWebAddress = (text: string) =>
  /^https?:\/\/\S+$/i.test(text) && URL.canParse(text);

/** A web address on its own, as a link to itself. */
function readAddress(text: string, schema: Schema) {
  const href = text.trim();
  const link = schema.marks.link?.create({ href });
  if (!link || !isWebAddress(href)) return;
  return new Slice(Fragment.from(schema.text(href, [link])), 0, 0);
}

/** The address of a paste that has only a web address, linked to itself. */
function pastedAddress({ content }: Slice) {
  const parts: { href?: string; text?: string }[] = [];
  content.descendants((node) => {
    const link = node.marks.find(({ type }) => type.name === "link");
    if (node.isLeaf) parts.push({ href: link?.attrs.href, text: node.text });
  });
  const [only, ...others] = parts;
  if (!only?.text || only.text !== only.href || others.length) return;
  return isWebAddress(only.text) ? only.text : undefined;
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
            clipboardTextParser: (text, context, plain, { state }) =>
              (!plain && canLink(state) && readAddress(text, state.schema)) ||
              markdownClipboard(text, context, createId),
            handlePaste: ({ dispatch, state }, { clipboardData }, slice) => {
              const href = canLink(state) && pastedAddress(slice);
              const linked = href && setTextMark(state, "link", { href });
              if (linked) {
                dispatch(asOneStep(linked));
                return true;
              }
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
