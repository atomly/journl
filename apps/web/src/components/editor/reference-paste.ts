import { createEditorId } from "@acme/better-editor/engine/id";
import { dropCopy } from "@acme/better-editor/engine/identity";
import { getPlainUrlForAutomaticReference } from "@acme/references";
import { Extension } from "@tiptap/core";
import { DOMSerializer, Fragment, type Node, Slice } from "@tiptap/pm/model";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import {
  insertTiptapReference,
  type ReferenceResolver,
} from "./reference-insertion";

// A copied URL is usable as-is. Only the original owns the pending lookup.
function detachLookups(fragment: Fragment): Fragment {
  const children: Node[] = [];
  fragment.forEach((node) => {
    if (
      ["contentReference", "referenceCard", "contentEmbed"].includes(
        node.type.name,
      ) &&
      node.attrs.props?.resolutionToken
    ) {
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

/** Run before the identity plugin. Declining leaves the original rich slice intact. */
export function referencePaste(
  services: () => {
    resolveUrl: ReferenceResolver;
    normalizeUrl?: (url: string) => string;
  },
) {
  return Extension.create({
    addProseMirrorPlugins() {
      // Keep clipboard exchange with tabs using the original inline marker.
      // Neither attribute is part of the stored document or shared state.
      const serializer = DOMSerializer.fromSchema(this.editor.schema);
      const clipboardSerializer = new DOMSerializer(
        {
          ...serializer.nodes,
          contentReference(node) {
            const props = node.attrs.props;
            return [
              "span",
              {
                "data-better-editor-attrs": JSON.stringify(node.attrs),
                "data-better-editor-inline": "contentReference",
                "data-better-editor-reference": "",
              },
              props.label || props.url || "Reference",
            ];
          },
        },
        serializer.marks,
      );
      return [
        new Plugin({
          props: {
            clipboardSerializer,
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
            transformPastedHTML(html) {
              if (!html.includes("data-better-editor-reference")) return html;
              const template = document.createElement("template");
              template.innerHTML = html;
              for (const span of template.content.querySelectorAll(
                "span[data-better-editor-reference][data-better-editor-attrs]",
              ))
                span.setAttribute(
                  "data-better-editor-inline",
                  "contentReference",
                );
              return template.innerHTML;
            },
          },
        }),
      ];
    },
    name: "journlReferencePaste",
    priority: 200,
  });
}
