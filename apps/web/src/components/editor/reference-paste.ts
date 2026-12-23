import { createEditorId } from "@acme/better-editor/engine/id";
import { dropCopy } from "@acme/better-editor/engine/identity";
import { getPlainUrlForAutomaticReference } from "@acme/references";
import { Extension } from "@tiptap/core";
import { Fragment, type Node, Slice } from "@tiptap/pm/model";
import { Plugin, TextSelection, type Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import {
  insertTiptapReference,
  type ReferenceResolver,
} from "./reference-insertion";

const REFERENCE_NODES = ["contentReference", "referenceCard", "contentEmbed"];

function lookupToken(node: Node): string | undefined {
  if (!REFERENCE_NODES.includes(node.type.name)) return;
  const token = node.attrs.props?.resolutionToken;
  return typeof token === "string" && token ? token : undefined;
}

// A copied URL is usable as-is. Only the original owns the pending lookup.
function detachLookups(fragment: Fragment): Fragment {
  const children: Node[] = [];
  fragment.forEach((node) => {
    if (lookupToken(node)) {
      children.push(
        node.type.create(
          {
            ...node.attrs,
            props: { ...node.attrs.props, resolutionToken: "" },
          },
          node.content,
          node.marks,
        ),
      );
    } else
      children.push(
        node.isLeaf ? node : node.copy(detachLookups(node.content)),
      );
  });
  return Fragment.fromArray(children);
}

function detachSlice(slice: Slice) {
  return new Slice(
    detachLookups(slice.content),
    slice.openStart,
    slice.openEnd,
  );
}

/**
 * Duplicating a block copies its pending lookup. Keep the token on the
 * occurrence that existed before the change and clear it on the copies.
 * Paste and drop already clear it, so this only catches other copy paths.
 */
function detachCopiedLookups(
  transactions: readonly Transaction[],
  before: Node,
  after: Node,
) {
  const inserted = new Set<string>();
  for (const transaction of transactions)
    for (const step of transaction.steps)
      if ("slice" in step && step.slice instanceof Slice)
        step.slice.content.descendants((node) => {
          const token = lookupToken(node);
          if (token) inserted.add(token);
        });
  if (!inserted.size) return;
  const found = new Map<string, { node: Node; pos: number }[]>();
  after.descendants((node, pos) => {
    const token = lookupToken(node);
    if (token && inserted.has(token))
      found.set(token, [...(found.get(token) ?? []), { node, pos }]);
  });
  const mapping = new Mapping();
  for (const transaction of transactions)
    mapping.appendMapping(transaction.mapping);
  const original = new Map<string, number>();
  before.descendants((node, pos) => {
    const token = lookupToken(node);
    const mapped = token && found.get(token) && mapping.mapResult(pos, 1);
    if (token && mapped && !mapped.deleted) original.set(token, mapped.pos);
  });
  const copies = [...found].flatMap(([token, matches]) => {
    if (matches.length < 2) return [];
    const kept = original.get(token) ?? matches[0]?.pos;
    return matches.filter((match) => match.pos !== kept);
  });
  return copies;
}

/** Run before the identity plugin. Declining leaves the original rich slice intact. */
export function referencePaste(
  services: () => {
    resolveUrl: ReferenceResolver;
    normalizeUrl?: (url: string) => string;
  },
) {
  return Extension.create({
    addProseMirrorPlugins() {
      return [
        new Plugin({
          appendTransaction(transactions, oldState, newState) {
            if (!transactions.some((transaction) => transaction.docChanged))
              return null;
            const copies = detachCopiedLookups(
              transactions,
              oldState.doc,
              newState.doc,
            );
            if (!copies?.length) return null;
            const tr = newState.tr;
            for (const { node, pos } of copies)
              tr.setNodeAttribute(pos, "props", {
                ...node.attrs.props,
                resolutionToken: "",
              });
            return tr.setMeta("addToHistory", false);
          },
          props: {
            handleDrop: (view, event, slice, moved) => {
              if (moved || !view.editable) return false;
              // Only the final drop event knows the current copy modifier.
              if (view.dragging)
                return dropCopy(
                  view,
                  event,
                  detachSlice(slice),
                  createEditorId,
                );

              const url = getPlainUrlForAutomaticReference({
                html: event.dataTransfer?.getData("text/html") ?? "",
                selectionEmpty: true,
                text: event.dataTransfer?.getData("text/plain") ?? "",
              });
              if (!url) return false;
              const target = view.posAtCoords({
                left: event.clientX,
                top: event.clientY,
              });
              if (
                !target ||
                view.state.doc.resolve(target.pos).parent.type.spec.code
              )
                return false;
              view.dispatch(
                view.state.tr.setSelection(
                  TextSelection.near(view.state.doc.resolve(target.pos)),
                ),
              );
              return insertTiptapReference(
                view,
                url,
                (value) => services().resolveUrl(value),
                "",
                undefined,
                services().normalizeUrl,
              );
            },
            handlePaste: (view, event) => {
              if (!view.editable) return false;
              const url = getPlainUrlForAutomaticReference({
                html: event.clipboardData?.getData("text/html") ?? "",
                selectionEmpty: view.state.selection.empty,
                text: event.clipboardData?.getData("text/plain") ?? "",
              });
              return Boolean(
                url &&
                  insertTiptapReference(
                    view,
                    url,
                    (value) => services().resolveUrl(value),
                    "",
                    undefined,
                    services().normalizeUrl,
                  ),
              );
            },
            transformPasted(slice, view) {
              return view.dragging ? slice : detachSlice(slice);
            },
          },
        }),
      ];
    },
    name: "journlReferencePaste",
    priority: 200,
  });
}
