"use client";

import { Button } from "@acme/ui/button";
import type { Editor } from "@tiptap/core";
import { cn } from "cn";
import type { ComponentProps, ReactNode } from "react";
import { type DocumentHeading, documentHeadings } from "../engine/headings";
import { bringIntoView } from "../engine/open-note";
import { useEditorInstance, useEditorSelector } from "./editor-root";

/**
 * The headings of a document as links to them, kept up to date.
 *
 * Use it as the view of the `tableOfContents` block, or anywhere else, such as
 * beside the document.
 */
export function TableOfContents({
  className,
  editor: explicit,
  empty = "Headings appear here.",
  untitled = "Untitled",
  ...props
}: Omit<ComponentProps<"nav">, "children"> & {
  editor?: Editor;
  /** Shown while the document has no headings. */
  empty?: ReactNode;
  /** The name of a heading without text. */
  untitled?: string;
}) {
  const editor = useEditorInstance(explicit);
  const headings =
    useEditorSelector(
      (instance) => documentHeadings(instance.state.doc),
      editor,
      sameHeadings,
    ) ?? [];
  const top = Math.min(...headings.map(({ level }) => level));
  return (
    <nav
      aria-label="Table of contents"
      {...props}
      className={cn("better-editor-table-of-contents", className)}
    >
      {headings.length ? (
        headings.map(({ id, level, text }) => (
          <Button
            key={id}
            variant="ghost"
            className="wrap-anywhere h-auto max-w-full whitespace-normal border-0 px-0 py-[3px] text-start font-normal text-[length:inherit] hover:bg-transparent"
            style={{ paddingInlineStart: `${(level - top) * 14}px` }}
            onClick={() => editor && bringIntoView(editor, id, "smooth")}
          >
            {text.trim() || untitled}
          </Button>
        ))
      ) : (
        <p>{empty}</p>
      )}
    </nav>
  );
}

function sameHeadings(a?: DocumentHeading[], b?: DocumentHeading[]) {
  return (
    a?.length === b?.length &&
    Boolean(
      a?.every((heading, index) => {
        const other = b?.[index];
        return (
          heading.id === other?.id &&
          heading.level === other.level &&
          heading.text === other.text
        );
      }),
    )
  );
}
