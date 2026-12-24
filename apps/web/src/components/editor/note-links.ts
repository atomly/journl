import { isCollaborationTransaction } from "@acme/better-editor/engine/collaboration";
import { closeEditorHistory } from "@acme/better-editor/engine/metadata";
import type { ReferenceProps } from "@acme/document";
import { type Editor, Extension, type Range } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import { type EditorState, PluginKey, TextSelection } from "@tiptap/pm/state";
import { exitSuggestion, Suggestion } from "@tiptap/suggestion";

/** A longer text after `@` is a sentence, not the name of a note. */
const MAX_QUERY = 60;

const noteLinksKey = new PluginKey<{
  active: boolean;
  query: string | null;
  range: Range;
}>("journlNoteLinks");

export type NoteLinkTarget = { documentId: string; href: string };

/** Keys the open list handles. The mounted menu replaces this handler. */
export type NoteLinkKeys = { onKeyDown?: (event: KeyboardEvent) => boolean };

/** Typing `@` starts a search for a note to link to. See `NoteLinkMenu`. */
export function createNoteLinks() {
  const keys: NoteLinkKeys = {};
  const extension = Extension.create({
    addProseMirrorPlugins() {
      // Tiptap asks `allow` and then `shouldShow` about the same transaction,
      // but only tells `allow` whether the menu was open before it.
      let wasOpen = false;
      return [
        Suggestion({
          allow: ({ isActive = false, range, state }) => {
            wasOpen = isActive;
            return takesNoteLink(state, range.from);
          },
          // Escape closes the menu for good, also when a space follows.
          allowSpaces: true,
          editor: this.editor,
          findSuggestionMatch: ({ $position }) => typedQuery($position),
          pluginKey: noteLinksKey,
          render: () => ({
            onKeyDown: ({ event }) => keys.onKeyDown?.(event) ?? false,
          }),
          // Clicking next to an old "@" must not open the menu, and neither
          // must an edit from another device.
          shouldShow: ({ editor, query, range, transaction }) => {
            if (transaction.getMeta(noteLinksKey)?.open) return true;
            if (!wasOpen)
              return (
                transaction.docChanged &&
                !query &&
                !isCollaborationTransaction(transaction)
              );
            return (
              transaction.docChanged ||
              !transaction.selectionSet ||
              noteLinksKey.getState(editor.state)?.range.from === range.from
            );
          },
        }),
      ];
    },
    name: "journlNoteLinks",
    // Switching to another window keeps the menu. Leaving the text closes it.
    onBlur() {
      const { dom } = this.editor.view;
      if (dom.ownerDocument.activeElement !== dom) closeNoteLinks(this.editor);
    },
    // Enter and the arrow keys belong to the list while it is open, also in a
    // table or a list. BetterEditor handles those with a priority up to 1100.
    priority: 1200,
  });
  return { extension, keys };
}

/** What the reader typed after `@`, while the list is open. */
export function noteLinkQuery(editor: Editor) {
  const state = noteLinksKey.getState(editor.state);
  if (!state?.active) return undefined;
  return {
    from: state.range.from,
    text: state.query ?? "",
    to: state.range.to,
  };
}

export function closeNoteLinks(editor: Editor) {
  if (!editor.isDestroyed && noteLinkQuery(editor))
    exitSuggestion(editor.view, noteLinksKey);
}

/** Replace what was typed with a link to the note, followed by a space. */
export function insertNoteLink(editor: Editor, note: NoteLinkTarget) {
  const query = noteLinkQuery(editor);
  const type = editor.schema.nodes.contentReference;
  if (!query || !type || !editor.isEditable) return false;
  const props: ReferenceProps = {
    blockId: "",
    documentId: note.documentId,
    // Without a label of its own, the link follows the title of the note.
    label: "",
    resolutionToken: "",
    targetKind: "document",
    url: note.href,
    version: 1,
  };
  const { from, to } = query;
  const tr = editor.state.tr.replaceWith(from, to, type.create({ props }));
  const after = tr.doc.resolve(from + 1).nodeAfter?.text;
  if (!after || !/^\s/.test(after)) tr.insertText(" ", from + 1);
  tr.setSelection(TextSelection.create(tr.doc, from + 2)).scrollIntoView();
  editor.view.dispatch(closeEditorHistory(tr));
  // The next words are their own step, so undo removes one thing at a time.
  editor.view.dispatch(closeEditorHistory(editor.state.tr));
  return true;
}

/** Undefined in an editor without `createNoteLinks`. */
export function canOpenNoteLinks(editor: Editor) {
  const { state } = editor;
  if (!noteLinksKey.getState(state)) return undefined;
  return (
    editor.isEditable &&
    state.selection instanceof TextSelection &&
    takesNoteLink(state, state.selection.to)
  );
}

/** Open the list without typing `@`. A few selected words become the search. */
export function openNoteLinks(editor: Editor) {
  if (!canOpenNoteLinks(editor)) return false;
  editor.view.focus();
  const { state } = editor;
  const { $from, $to } = state.selection;
  const words = $from.sameParent($to)
    ? textBetween($from.parent, $from.parentOffset, $to.parentOffset)
    : "";
  const search =
    words.length <= MAX_QUERY && /^[^\s@\uFFFC][^@\uFFFC]*$/.test(words);
  const at = search ? $from : $to;
  const before = textBetween(at.parent, 0, at.parentOffset);
  const typed = /[^\s(\uFFFC]$/.test(before) ? " @" : "@";
  const tr = state.tr.insertText(typed, at.pos);
  const end = at.pos + typed.length + (search ? words.length : 0);
  tr.setSelection(TextSelection.create(tr.doc, end)).scrollIntoView();
  editor.view.dispatch(
    closeEditorHistory(tr).setMeta(noteLinksKey, { open: true }),
  );
  return true;
}

function takesNoteLink(state: EditorState, pos: number) {
  const type = state.schema.nodes.contentReference;
  const $pos = state.doc.resolve(pos);
  const index = $pos.index();
  return Boolean(
    type &&
      $pos.parent.isTextblock &&
      $pos.parent.canReplaceWith(index, index, type) &&
      !state.schema.marks.code?.isInSet($pos.marks()),
  );
}

/** Each inline leaf, such as a finished link, counts as one position. */
function textBetween(node: ResolvedPos["parent"], from: number, to: number) {
  return node.textBetween(from, to, undefined, "\uFFFC");
}

/** `@` counts after a space or an opening bracket, never inside an address. */
function typedQuery($position: ResolvedPos) {
  const { parent, parentOffset, pos } = $position;
  if (!parent.isTextblock) return null;
  const before = textBetween(parent, 0, parentOffset);
  const text = /(?:^|[\s(\uFFFC])(@(?!\s)[^@\uFFFC]*)$/.exec(before)?.[1];
  if (!text || text.length > MAX_QUERY + 1) return null;
  return {
    query: text.slice(1),
    range: { from: pos - text.length, to: pos },
    text,
  };
}
