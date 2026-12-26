"use client";

import type { Editor } from "@tiptap/core";
import type { ComponentProps } from "react";
import { useEditorInstance } from "./editor-root";
import { useHandleVisibility } from "./handle-visibility";
import { TiptapSideMenu } from "./side-menu";
import { useEditorEditable } from "./use-editor-editable";

type SideMenuProps = Omit<
  ComponentProps<typeof TiptapSideMenu>,
  "editor" | "visible"
>;

export function BlockHandle({
  editor: explicit,
  ...props
}: SideMenuProps & { editor?: Editor }) {
  const editor = useEditorInstance(explicit);
  const editable = useEditorEditable(editor);
  return editor && editable ? <Handle {...props} editor={editor} /> : null;
}

function Handle(props: SideMenuProps & { editor: Editor }) {
  const visible = useHandleVisibility(props.editor);
  return <TiptapSideMenu {...props} visible={visible} />;
}
