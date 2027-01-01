import { GapCursor } from "@tiptap/pm/gapcursor";
import { Fragment, type Node } from "@tiptap/pm/model";
import {
  type EditorState,
  NodeSelection,
  type Selection,
  TextSelection,
  type Transaction,
} from "@tiptap/pm/state";
import {
  addRow,
  CellSelection,
  deleteCellSelection,
  goToNextCell,
  isInTable,
  selectedRect,
} from "@tiptap/pm/tables";
import type { BlockKeys } from "../spec/types";
import { clearBlockSelection, hasBlockSelection } from "./block-selection";
import { indentBlock, selectedBlock, selectedBlocks } from "./commands";
import { blockDefinition, defaultBody, defaultName } from "./compile";
import {
  blockAt,
  type IdFactory,
  insertChildren,
  joinBlocks,
  removeBlock,
  splitBlock,
} from "./identity";
import { BlockSelection } from "./selection";
import { isCollapsed } from "./toggle";
import { asOneStep } from "./undo-step";
import { turnInto } from "./writing";

/**
 * What a key does: a change, nothing at all, or what the browser does with it.
 *
 * "Nothing" is an answer too. It keeps every other rule from running.
 */
export type Answer = Transaction | "nothing" | "browser";

/** What the definition of a block says about keys. */
function keysOf(state: EditorState, block: Node): BlockKeys {
  const body = block.firstChild;
  if (!body) return {};
  const definition = blockDefinition(body);
  if (definition?.kind !== "block") return {};
  const open = !isCollapsed(state, block.attrs.id);
  return definition.keys?.(body.attrs.props ?? {}, { open }) ?? {};
}

const isOrdinary = (body: Node) =>
  body.type.name === defaultName(body.type.schema);
const isEmptyLine = (block: Node) =>
  Boolean(
    block.firstChild &&
      isOrdinary(block.firstChild) &&
      !block.firstChild.content.size &&
      block.childCount === 1,
  );
const isCode = (body: Node) => Boolean(body.type.spec.code);

function newLine(state: EditorState, createId: IdFactory) {
  const wrapper = state.schema.nodes.betterEditorBlock;
  const body = defaultBody(state.schema);
  if (!wrapper || !body) throw new Error("Missing the block for ordinary text");
  return wrapper.createChecked({ id: createId() }, body);
}

function addLine(tr: Transaction, pos: number, line: Node) {
  tr.insert(pos, line);
  return tr.setSelection(TextSelection.create(tr.doc, pos + 2));
}

/** Enter. */
export function enter(state: EditorState, createId: IdFactory): Answer {
  const { selection, tr } = state;
  if (selection instanceof GapCursor)
    return addLine(tr, selection.from, newLine(state, createId));
  if (hasBlockSelection(state)) {
    const last = selectedBlocks(state).at(-1);
    if (!last?.node.firstChild) return "nothing";
    return last.node.firstChild.isTextblock
      ? tr.setSelection(
          TextSelection.create(
            state.doc,
            last.pos + last.node.firstChild.nodeSize,
          ),
        )
      : addLine(tr, last.pos + last.node.nodeSize, newLine(state, createId));
  }
  const { $from, $to } = selection;
  const here = selectedBlock(state);
  if (!here) return "browser";
  if (selection instanceof CellSelection)
    return addLine(tr, here.pos + here.node.nodeSize, newLine(state, createId));
  if (selection instanceof NodeSelection)
    return tr.setSelection(TextSelection.near(state.doc.resolve(here.pos + 2)));
  if (isCode($from.parent)) return tr.insertText("\n");
  if ([$from, $to].some(({ parent }) => parent.type.name === "tableParagraph"))
    return $from.sameParent($to) ? tr.insertText("\n") : "nothing";

  // Selected text goes first. The rest is about what is left.
  tr.deleteSelection();
  const target = selectedBlock(tr);
  const body = target?.node.firstChild;
  if (!target || !body) return "nothing";
  const offset = tr.selection.$from.parentOffset;
  const atEnd = offset === body.content.size;
  const keys = keysOf(state, target.node);
  const last =
    target.parentId !== null &&
    target.index === target.siblings.childCount - 1 &&
    target.node.childCount === 1;
  if (selection.empty && !body.content.size) {
    if (keys.enterWhenEmpty === "leave")
      return (last && indentBlock(state, true)) || becomeText(state);
    if (last && isOrdinary(body)) {
      const parent = blockAt(state.doc, target.parentId ?? "").node;
      if (keysOf(state, parent).emptyLastLineInside === "leave")
        return indentBlock(state, true) ?? "nothing";
    }
  }
  if (atEnd && keys.enterAtEnd === "text below")
    return addLine(
      tr,
      target.pos + target.node.nodeSize,
      newLine(state, createId),
    );
  if (atEnd && keys.enterAtEnd === "text inside") {
    const line = Fragment.from(newLine(state, createId));
    insertChildren(tr, target.id, line, "start");
    const pos = target.pos + 1 + body.nodeSize + 1;
    return tr.setSelection(TextSelection.create(tr.doc, pos + 2));
  }
  splitBlock(tr, target.id, offset, createId);
  const next = selectedBlock(tr);
  if (!next?.node.firstChild) return tr;
  if (atEnd && keys.enterAtEnd === "text")
    return turnInto(tr, next.id, defaultName(state.schema)) ?? tr;
  const { props } = next.node.firstChild.attrs;
  if (!props || !keys.notCopied) return tr;
  const kept = Object.entries(props).filter(
    ([name]) => !keys.notCopied?.includes(name),
  );
  return tr.setNodeMarkup(next.pos + 1, undefined, {
    props: Object.fromEntries(kept),
  });
}

/** Shift+Enter: a line break in the text. */
export function lineBreak(state: EditorState): Answer {
  return hasBlockSelection(state) ? "nothing" : state.tr.insertText("\n");
}

/** For Enter, Backspace and Delete. They belong to the typing around them. */
function becomeText(state: EditorState): Answer {
  const target = selectedBlock(state);
  const name = defaultName(state.schema);
  return (target && turnInto(state.tr, target.id, name)) || "nothing";
}

/** Whether the cursor is in an empty block that Backspace only turns into text. */
export function leavesWhenEmpty(state: EditorState) {
  const target = selectedBlock(state);
  if (
    !target ||
    !(state.selection instanceof TextSelection) ||
    !state.selection.empty ||
    target.node.firstChild?.content.size
  )
    return false;
  const keys = keysOf(state, target.node);
  return keys.enterWhenEmpty === "leave" && Boolean(keys.backspaceAtStart);
}

/** Backspace. */
export function backspace(state: EditorState): Answer {
  const answer = erase(state, "before");
  if (answer) return answer;
  const target = selectedBlock(state);
  const body = target?.node.firstChild;
  if (!target || !body) return "nothing";
  const { backspaceAtStart } = keysOf(state, target.node);
  if (leavesWhenEmpty(state) || backspaceAtStart === "become text")
    return becomeText(state);
  if (backspaceAtStart === "move out")
    return indentBlock(state, true) ?? becomeText(state);

  const beside = target.index ? target.siblings.child(target.index - 1) : null;
  const special = !isOrdinary(body);
  if (special && !isCode(body)) {
    if (!beside) return becomeText(state);
    // An empty line above goes, so that a heading stays a heading.
    if (
      beside.childCount === 1 &&
      beside.firstChild?.isTextblock &&
      !beside.firstChild.content.size
    )
      return state.tr.delete(target.pos - beside.nodeSize, target.pos);
  }
  const above =
    beside ??
    (target.parentId ? blockAt(state.doc, target.parentId).node : null);
  if (above?.firstChild && canJoin(above.firstChild, body))
    return joinBlocks(state.tr, above.attrs.id, target.id);
  if (special) return becomeText(state);
  if (!above) return "nothing";
  if (isEmptyLine(target.node)) {
    const tr = removeBlock(state.tr, target.id);
    return goTo(tr, above.attrs.id, "end");
  }
  return above.firstChild?.isAtom
    ? goTo(state.tr, above.attrs.id, "end")
    : "nothing";
}

/** Delete: the mirror of Backspace. */
export function deleteForward(state: EditorState): Answer {
  const answer = erase(state, "after");
  if (answer) return answer;
  const target = selectedBlock(state);
  const body = target?.node.firstChild;
  if (!target || !body) return "nothing";
  const below = nextBlock(state, target.pos);
  if (below?.firstChild && canJoin(body, below.firstChild))
    return joinBlocks(state.tr, target.id, below.attrs.id);
  if (!body.content.size && !isOrdinary(body)) return becomeText(state);
  if (!below?.firstChild) return "nothing";
  if (isEmptyLine(target.node))
    return goTo(removeBlock(state.tr, target.id), below.attrs.id, "start");
  if (isEmptyLine(below)) return removeBlock(state.tr, below.attrs.id);
  return below.firstChild.isAtom
    ? goTo(state.tr, below.attrs.id, "start")
    : "nothing";
}

/** The block that a reader sees after this one. */
function nextBlock(state: EditorState, pos: number): Node | null {
  const block = state.doc.nodeAt(pos);
  if (block?.childCount === 2 && !isCollapsed(state, block.attrs.id))
    return block.child(1).firstChild;
  const $pos = state.doc.resolve(pos);
  for (let depth = $pos.depth; depth >= 0; depth -= 2) {
    const next = $pos.node(depth).maybeChild($pos.index(depth) + 1);
    if (next) return next;
  }
  return null;
}

/** What both keys share. `null` when the cursor is at the edge of its text. */
function erase(state: EditorState, side: "before" | "after"): Answer | null {
  const { selection, tr } = state;
  if (selection instanceof CellSelection) {
    deleteCellSelection(state, (change) => {
      for (const step of change.steps) tr.step(step);
    });
    return tr;
  }
  if (selection instanceof GapCursor) {
    const { nodeAfter, nodeBefore } = selection.$from;
    const block = side === "before" ? nodeBefore : nodeAfter;
    return block ? goTo(tr, block.attrs.id, "start") : "nothing";
  }
  if (!selection.empty) return tr.deleteSelection();
  const { parent, parentOffset } = selection.$from;
  if (parentOffset !== (side === "before" ? 0 : parent.content.size))
    return "browser";
  return isInTable(state) ? "nothing" : null;
}

/** Text joins text. Code only joins code, so that neither changes into the other. */
function canJoin(above: Node, below: Node) {
  return (
    above.isTextblock &&
    below.isTextblock &&
    isCode(above) === isCode(below) &&
    above.type.validContent(above.content.append(below.content))
  );
}

/**
 * Put the cursor at one end of the text of a block. One without text is
 * selected from that end.
 */
function goTo(tr: Transaction, id: string, end: "start" | "end") {
  const { node, pos } = blockAt(tr.doc, id);
  const body = node.firstChild;
  const ends = [pos, pos + node.nodeSize] as const;
  let selection: Selection =
    end === "start"
      ? BlockSelection.create(tr.doc, ends[0], ends[1])
      : BlockSelection.create(tr.doc, ends[1], ends[0]);
  if (body && !body.isAtom)
    selection =
      end === "start"
        ? TextSelection.near(tr.doc.resolve(pos + 1))
        : TextSelection.near(tr.doc.resolve(pos + 1 + body.nodeSize), -1);
  return tr.setSelection(selection);
}

/** Tab and Shift+Tab: the next cell, the lines of code, or the blocks. */
export function indent(state: EditorState, out: boolean): Answer {
  const { selection, tr } = state;
  if (isInTable(state)) return nextCell(state, out ? -1 : 1);
  const { $from, $to } = selection;
  if (isCode($from.parent) && $from.sameParent($to)) {
    if (selection.empty && !out) return tr.insertText("\t");
    const start = $from.start();
    const text = $from.parent.textContent;
    let line = text.lastIndexOf("\n", $from.parentOffset - 1) + 1;
    const lines: number[] = [];
    do {
      lines.push(start + line);
      line = text.indexOf("\n", line) + 1;
    } while (line && start + line < $to.pos);
    for (const pos of lines.reverse()) {
      const [indentation = ""] = /^(\t| {2})?/.exec(
        text.slice(pos - start),
      ) ?? [""];
      if (out) tr.delete(pos, pos + indentation.length);
      else tr.insert(pos, state.schema.text("\t"));
    }
    return asOneStep(tr);
  }
  return indentSelected(state, out);
}

/** Move the selected blocks into the one above, or out of the one they are in. */
export function indentSelected(state: EditorState, out: boolean): Answer {
  return (
    indentBlock(state, out) ?? (selectedBlock(state) ? "nothing" : "browser")
  );
}

function nextCell(state: EditorState, direction: 1 | -1): Answer {
  let answer: Answer = "nothing";
  const moved = goToNextCell(direction)(state, (tr) => {
    answer = tr;
  });
  if (moved || direction === -1) return answer;
  // Tab in the last cell adds a row.
  const bounds = selectedRect(state);
  const rowStart = bounds.tableStart + bounds.table.content.size;
  const tr = addRow(asOneStep(state.tr), bounds, bounds.map.height);
  return tr.setSelection(TextSelection.near(tr.doc.resolve(rowStart + 1)));
}

/**
 * Escape: from the text to its block, and from selected blocks back to the
 * first text in them. Without any text in them, they stay selected.
 */
export function escapeKey(state: EditorState): Answer {
  if (hasBlockSelection(state)) {
    const { from, to } = state.selection;
    const cleared = clearBlockSelection(state);
    if (!cleared) return "nothing";
    const cursor = cleared.selection.from;
    return cursor > from && cursor < to ? cleared : "nothing";
  }
  const target = selectedBlock(state);
  if (!target || state.selection instanceof NodeSelection) return "nothing";
  return state.tr.setSelection(BlockSelection.at(state.doc, target.pos));
}

/** Mod+Enter: change what the block says, such as the tick of a checklist item. */
export function change(state: EditorState): Answer {
  const target = selectedBlock(state);
  if (!target?.node.firstChild) return "browser";
  const { modEnter } = keysOf(state, target.node);
  if (!modEnter) return "browser";
  const { attrs } = target.node.firstChild;
  return asOneStep(state.tr).setNodeMarkup(target.pos + 1, undefined, {
    ...attrs,
    props: { ...attrs.props, ...modEnter },
  });
}
