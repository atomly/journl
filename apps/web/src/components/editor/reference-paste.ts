import { getPlainUrlForAutomaticReference } from "@acme/references";
import { Extension } from "@tiptap/core";
import { Plugin, TextSelection } from "@tiptap/pm/state";
import {
  insertTiptapReference,
  type ReferenceResolver,
} from "./reference-insertion";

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
          props: {
            handleDrop: (view, event, _slice, moved) => {
              if (moved || !view.editable) return false;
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
          },
        }),
      ];
    },
    name: "journlReferencePaste",
    priority: 200,
  });
}
