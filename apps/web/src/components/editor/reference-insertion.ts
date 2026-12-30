import { selectedBlock } from "@acme/better-editor/engine/commands";
import { createEditorId } from "@acme/better-editor/engine/id";
import { asOneStep } from "@acme/better-editor/engine/undo-step";
import type { ReferenceProps } from "@acme/document";
import type { ReferenceTarget } from "@acme/references";
import type { Node } from "@tiptap/pm/model";
import { NodeSelection, TextSelection } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
import { convertReference } from "./references";

export type ReferenceResolver = (url: string) => Promise<{
  items: {
    target: ReferenceTarget | null;
    preview: { status: string; href?: string };
  }[];
}>;

/** Resolution follows a token, never a stale ProseMirror position or DOM wrapper. */
export function insertTiptapReference(
  view: EditorView,
  url: string,
  resolve: ReferenceResolver,
  label = "",
  display?: "contentReference" | "referenceCard",
  normalizeUrl?: (url: string) => string,
) {
  if (!view.editable) return false;
  let parsed: URL;
  try {
    parsed = new URL(normalizeUrl?.(url) ?? url);
  } catch {
    return false;
  }
  if (
    !/^https?:$/.test(parsed.protocol) ||
    parsed.username ||
    parsed.password ||
    parsed.href.length > 2048
  )
    return false;
  const type = view.state.schema.nodes.contentReference;
  const target = selectedBlock(view.state);
  if (
    !type ||
    !target ||
    view.state.selection.$from.parent.type.name === "codeBlock"
  )
    return false;
  const token = createEditorId();
  const props: ReferenceProps = {
    blockId: "",
    documentId: "",
    label,
    resolutionToken: token,
    targetKind: "external",
    url: parsed.href,
    version: 1,
  };
  const body = target.node.firstChild;
  if (body?.type.name === "table" && display === "referenceCard") return false;
  const rootCard =
    display !== "contentReference" &&
    body?.type.name === "paragraph" &&
    !body.content.size &&
    target.parentId === null;
  const original = view.state.doc.slice(
    view.state.selection.from,
    view.state.selection.to,
  ).content;
  const transaction = view.state.tr;
  if (rootCard) {
    const card = view.state.schema.nodes.referenceCard;
    const paragraph = view.state.schema.nodes.paragraph;
    const wrapper = view.state.schema.nodes.betterEditorBlock;
    if (!card || !paragraph || !wrapper || !body) return false;
    transaction.replaceWith(
      target.pos + 1,
      target.pos + 1 + body.nodeSize,
      card.create({ props }),
    );
    const changed = transaction.doc.nodeAt(target.pos);
    if (!changed) return false;
    const nextPos = target.pos + changed.nodeSize;
    transaction.insert(
      nextPos,
      wrapper.createChecked({ id: createEditorId() }, paragraph.create()),
    );
    transaction.setSelection(
      TextSelection.create(transaction.doc, nextPos + 2),
    );
  } else {
    const from = transaction.selection.from;
    transaction.replaceSelectionWith(type.create({ props }), false);
    if (display === "referenceCard")
      transaction.setSelection(NodeSelection.create(transaction.doc, from));
  }
  view.dispatch(asOneStep(transaction, token));
  if (!rootCard && display === "referenceCard") {
    const conversion = convertReference(view.state, display, () =>
      createEditorId(),
    );
    if (conversion) {
      view.dispatch(asOneStep(conversion, token));
      const current = selectedBlock(view.state);
      if (current) {
        const end = current.pos + current.node.nodeSize;
        view.dispatch(
          view.state.tr.setSelection(
            TextSelection.near(view.state.doc.resolve(end), 1),
          ),
        );
      }
    }
  }
  /**
   * Every node that still carries this lookup. Copies lose the token when
   * they are pasted, dropped or duplicated, so a match is the inserted
   * reference, wherever edits have moved it.
   */
  function pending() {
    const matches: { pos: number; node: Node }[] = [];
    view.state.doc.descendants((node, pos) => {
      if (
        node.attrs.props?.resolutionToken === token &&
        node.attrs.props?.url === props.url
      )
        matches.push({ node, pos });
    });
    return matches;
  }
  const apply = (resolved?: Partial<ReferenceProps>, failed = false) => {
    const tr = view.state.tr;
    // Work from the end so earlier positions stay valid.
    for (const { node, pos } of pending().reverse()) {
      // A card already holds a usable URL. An interrupted lookup during reload
      // must not turn it into a paragraph in the next collaboration update.
      if (failed && node.isInline)
        tr.replaceWith(
          pos,
          pos + node.nodeSize,
          label && original.size
            ? original
            : view.state.schema.text(parsed.href),
        );
      else
        tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          props: { ...node.attrs.props, ...resolved, resolutionToken: "" },
        });
    }
    if (!tr.docChanged) return;
    // The address takes the place of the reference, so undo removes both.
    view.dispatch(
      failed ? asOneStep(tr, token) : tr.setMeta("addToHistory", false),
    );
  };
  const settle = (resolved?: Partial<ReferenceProps>, failed = false) => {
    if (view.isDestroyed) return;
    if (view.editable) {
      apply(resolved, failed);
      return;
    }
    // The editor is locked while the assistant writes. Finish the lookup once
    // it is unlocked, rather than leaving the reference pending.
    const observer = new MutationObserver(() => {
      if (view.isDestroyed) observer.disconnect();
      else if (view.editable) {
        observer.disconnect();
        apply(resolved, failed);
      }
    });
    observer.observe(view.dom, {
      attributeFilter: ["contenteditable"],
      attributes: true,
    });
  };
  void resolve(parsed.href)
    .then(({ items }) => {
      const result = items[0];
      const target = result?.target;
      settle(
        !target
          ? { label: label || parsed.hostname }
          : target.kind === "document"
            ? {
                blockId: target.blockId ?? "",
                documentId: target.documentId,
                targetKind: "document",
                url:
                  result?.preview.status === "ready"
                    ? (result.preview.href ?? parsed.href)
                    : parsed.href,
              }
            : { targetKind: "external", url: target.url },
      );
    })
    .catch(() => settle(undefined, true));
  return true;
}
