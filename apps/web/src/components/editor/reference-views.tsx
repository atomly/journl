"use client";

import { tableOfContents } from "@acme/better-editor/nodes/table-of-contents";
import { compose } from "@acme/better-editor/spec/compose";
import { TableOfContents } from "@acme/better-editor/ui/table-of-contents";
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

const viewed = compose(...references, tableOfContents);

/** The blocks that React draws: references and the table of contents. */
export function useReferenceViews() {
  return useNodeViews(viewed);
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
      {(view) =>
        view.type === "tableOfContents" ? (
          <TableOfContents editor={view.editor} />
        ) : (
          <ReferenceSurface view={view} {...options} />
        )
      }
    </NodeViews>
  );
}
