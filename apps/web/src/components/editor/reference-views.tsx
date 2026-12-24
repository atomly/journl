"use client";

import {
  NodeViews,
  type MountedNode as ReferenceView,
  useNodeViews,
} from "@acme/better-editor/ui/views";
import type { DocumentBlock, ReferenceProps } from "@acme/document";
import { references } from "@acme/document/definition";
import type { ReactNode } from "react";
import { ReferenceSurface } from "./reference-surface";

export type ReferenceActionTarget = Pick<
  ReferenceView,
  "editor" | "node" | "getPos"
> & { withinTable: boolean; props: ReferenceProps };
export type ReferenceViewsOptions = {
  renderEmbeddedContent?: (blocks: readonly DocumentBlock[]) => ReactNode;
  renderActions?: (target: ReferenceActionTarget) => ReactNode;
  maxEmbedDepth?: number;
};

export function useReferenceViews() {
  return useNodeViews(references);
}
export function ReferenceViews({
  store,
  ...options
}: { store: ReturnType<typeof useReferenceViews> } & ReferenceViewsOptions) {
  return (
    <NodeViews
      store={store}
      fallback={() => (
        <span className="content-reference-status">Unavailable target</span>
      )}
    >
      {(view) => <ReferenceSurface view={view} {...options} />}
    </NodeViews>
  );
}
