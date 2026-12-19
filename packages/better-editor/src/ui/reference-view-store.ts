import { type MountedNode, nodeViewStore } from "./node-view-store";
export type ReferenceView = MountedNode;
export function referenceViewStore() {
  return nodeViewStore(["contentReference", "referenceCard", "contentEmbed"]);
}
