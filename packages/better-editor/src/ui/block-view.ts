import type { NodeViewRendererProps } from "@tiptap/core";
import type { NodeView } from "@tiptap/pm/view";
import { editorColor } from "../engine/colors";
import { isCollapsed, isToggle, toggleCollapsed } from "../engine/toggle";
import { editorEditability } from "./editor-editability";

/** Controls are view state, outside contentDOM and clipboard/storage serialization. */
export function blockView({
  node: initial,
  getPos,
  editor,
}: NodeViewRendererProps): NodeView {
  let node = initial;
  let collapsed = false;
  let listening = false;
  const dom = document.createElement("div");
  dom.dataset.betterEditorBlock = "";
  const controls = document.createElement("div");
  controls.dataset.betterEditorBlockControls = "";
  controls.contentEditable = "false";
  const check = document.createElement("input");
  check.type = "checkbox";
  check.setAttribute("aria-label", "Checklist item complete");
  const toggle = document.createElement("button");
  toggle.type = "button";
  const contentDOM = document.createElement("div");
  contentDOM.dataset.betterEditorContent = "";
  controls.append(check, toggle);
  dom.append(controls, contentDOM);
  const editable = editorEditability(editor);
  const syncEditable = () => {
    check.disabled = !editable.snapshot();
  };
  const unsubscribeEditable = editable.subscribe(syncEditable);
  const sync = () => {
    dom.dataset.blockId = node.attrs.id;
    const body = node.firstChild;
    dom.dataset.blockType = body?.type.name ?? "";
    dom.style.color = editorColor(body?.attrs.props?.textColor);
    dom.style.backgroundColor = editorColor(
      body?.attrs.props?.backgroundColor,
      true,
    );
    check.hidden = body?.type.name !== "checkListItem";
    check.checked = Boolean(body?.attrs.props?.checked);
    syncEditable();
    toggle.hidden = !isToggle(body);
    collapsed = isCollapsed(editor.state, node.attrs.id);
    if (listening === toggle.hidden) {
      if (toggle.hidden) editor.off("transaction", syncCollapsed);
      else editor.on("transaction", syncCollapsed);
      listening = !toggle.hidden;
    }
    toggle.setAttribute(
      "aria-label",
      collapsed ? "Expand content" : "Collapse content",
    );
    toggle.setAttribute("aria-expanded", String(!collapsed));
    // Hidden controls must not contribute to the editor's text content.
    toggle.textContent = toggle.hidden ? "" : collapsed ? "▸" : "▾";
    controls.hidden = check.hidden && toggle.hidden;
    dom.dataset.collapsed = String(!toggle.hidden && collapsed);
  };
  check.addEventListener("change", () => {
    const pos = getPos();
    const body = node.firstChild;
    if (
      !editor.isEditable ||
      pos === undefined ||
      body?.type.name !== "checkListItem"
    ) {
      sync();
      return;
    }
    editor.view.dispatch(
      editor.state.tr.setNodeMarkup(pos + 1, undefined, {
        ...body.attrs,
        props: { ...body.attrs.props, checked: check.checked },
      }),
    );
  });
  // Pressing the arrow must not drop the selection it is about to toggle.
  toggle.addEventListener("mousedown", (event) => event.preventDefault());
  toggle.addEventListener("click", () => {
    const tr = toggleCollapsed(editor.state, node.attrs.id);
    if (tr) editor.view.dispatch(tr);
  });
  const syncCollapsed = () => {
    if (collapsed !== isCollapsed(editor.state, node.attrs.id)) sync();
  };
  sync();
  return {
    contentDOM,
    destroy: () => {
      editor.off("transaction", syncCollapsed);
      unsubscribeEditable();
    },
    dom,
    ignoreMutation: (mutation) =>
      mutation.type !== "selection" &&
      (mutation.target === dom || controls.contains(mutation.target)),
    stopEvent: (event) =>
      event.target instanceof globalThis.Node &&
      controls.contains(event.target),
    update(next) {
      if (next.type !== node.type) return false;
      node = next;
      sync();
      return true;
    },
  };
}
