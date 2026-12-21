import { documentExtensions } from "../engine/schema";
import { blockView } from "./block-view";

/** Optional checkbox/toggle DOM controls, without other node views. */
export function blockPresentationExtensions() {
  return documentExtensions()
    .filter((extension) => extension.name === "betterEditorBlock")
    .map((extension) => extension.extend({ addNodeView: () => blockView }));
}
