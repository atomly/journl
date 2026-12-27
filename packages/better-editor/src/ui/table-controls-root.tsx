"use client";

import type { Editor } from "@tiptap/core";
import type { ComponentProps } from "react";
import { useEditorInstance } from "./editor-root";
import { useHandleVisibility } from "./handle-visibility";
import { TiptapTableHandles } from "./table-handles";
import { useEditorEditable } from "./use-editor-editable";

type HandlesProps = Omit<
  ComponentProps<typeof TiptapTableHandles>,
  "editor" | "visible"
>;

export function TableControls({
  editor: explicit,
  ...props
}: HandlesProps & { editor?: Editor }) {
  const editor = useEditorInstance(explicit);
  const editable = useEditorEditable(editor);
  return editor && editable ? <Handles {...props} editor={editor} /> : null;
}

function Handles(props: HandlesProps & { editor: Editor }) {
  const visible = useHandleVisibility(props.editor);
  return <TiptapTableHandles {...props} visible={visible} />;
}
