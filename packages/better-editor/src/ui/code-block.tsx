"use client";

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import {
  NodeViewContent,
  NodeViewWrapper,
  type ReactNodeViewProps,
  ReactNodeViewRenderer,
} from "@tiptap/react";
import { memo } from "react";
import { asOneStep } from "../engine/undo-step";
import { EditorHint, restoreEditorFocus } from "./controls";
import { useEditorEditable } from "./use-editor-editable";

const languageLabel = (value: string) =>
  value === "auto" ? "Auto detect" : value === "text" ? "Plain text" : value;

// Text edits do not need to rebuild the language menu's option list.
const LanguageMenu = memo(function LanguageMenu({
  editor,
  getPos,
  blockProps,
  languages,
}: Pick<ReactNodeViewProps, "editor" | "getPos"> & {
  blockProps?: Record<string, unknown> | null;
  languages: readonly string[];
}) {
  const editable = useEditorEditable(editor);
  const language =
    typeof blockProps?.language === "string" ? blockProps.language : "auto";
  const options = languages.includes(language)
    ? languages
    : [...languages, language];
  return (
    <div
      className="better-editor-code-controls"
      contentEditable={false}
      data-tiptap-controls=""
      data-tiptap-owner={editor.instanceId}
    >
      <Select
        value={language}
        items={Object.fromEntries(
          options.map((value) => [value, languageLabel(value)]),
        )}
        disabled={!editable}
        onValueChange={(value) => {
          if (!value || editor.isDestroyed) return;
          const pos = getPos();
          const current =
            pos === undefined ? null : editor.state.doc.nodeAt(pos);
          if (pos === undefined || current?.type.name !== "codeBlock") return;
          editor.view.dispatch(
            asOneStep(editor.state.tr).setNodeMarkup(pos, undefined, {
              ...current.attrs,
              props: { ...current.attrs.props, language: value },
            }),
          );
        }}
      >
        <EditorHint label="Code language">
          <SelectTrigger
            size="sm"
            aria-label="Code language"
            className="border-transparent text-zinc-300 hover:text-white"
          >
            <SelectValue />
          </SelectTrigger>
        </EditorHint>
        <SelectContent
          align="start"
          alignItemWithTrigger={false}
          className="max-h-72 border border-sidebar-border"
          data-tiptap-controls=""
          data-tiptap-owner={editor.instanceId}
          finalFocus={() => restoreEditorFocus(editor)}
        >
          <SelectGroup>
            {options.map((value) => (
              <SelectItem key={value} value={value}>
                {languageLabel(value)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
    </div>
  );
});

function CodeBlock({
  node,
  editor,
  getPos,
  languages,
}: ReactNodeViewProps & { languages: readonly string[] }) {
  return (
    <NodeViewWrapper
      className="better-editor-code-block"
      data-better-editor-body="codeBlock"
      data-better-editor-attrs={JSON.stringify(node.attrs)}
    >
      <LanguageMenu
        editor={editor}
        getPos={getPos}
        blockProps={node.attrs.props}
        languages={languages}
      />
      <NodeViewContent<"pre">
        as="pre"
        spellCheck={false}
        style={{ whiteSpace: "pre" }}
      />
    </NodeViewWrapper>
  );
}

/**
 * The editor handles everything but the language menu. By default, Tiptap also
 * keeps a press beside the code from it, and the editor then undoes a move to
 * the start of the note that follows soon.
 */
function isForLanguageMenu({ event }: { event: Event }) {
  // A dragged block can be dropped anywhere.
  if (event.type.startsWith("drag") || event.type === "drop") return false;
  return (
    event.target instanceof Element &&
    event.target.closest(".better-editor-code-controls") !== null
  );
}

/** UI language choices are consumer input, independent of highlighting implementation. */
export function createCodeBlockPresentation({
  languages = [],
}: {
  languages?: readonly string[];
} = {}) {
  const options = [
    "auto",
    "text",
    ...languages.filter((name) => name !== "auto" && name !== "text"),
  ];
  const View = (props: ReactNodeViewProps) => (
    <CodeBlock {...props} languages={options} />
  );
  return {
    addNodeView: () =>
      ReactNodeViewRenderer(View, {
        contentDOMElementTag: "code",
        stopEvent: isForLanguageMenu,
      }),
  };
}
