import { type documentBlocks, zReferenceProps } from "@acme/document";
import { describeExternal, type ReferencePreviewData } from "@acme/references";
import { isRecord } from "~/lib/is-record";
import { journalTitle } from "~/lib/journal-date";
import { pageName } from "~/lib/page-and-folder-names";

export function truncate(text: string, max: number) {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > max
    ? { text: `${normalized.slice(0, max - 1).trimEnd()}…`, truncated: true }
    : { text: normalized, truncated: false };
}

/** What a note is called on screen. */
export function noteTitle({
  kind,
  title,
}: Pick<ReferencePreviewData, "kind" | "title">) {
  if (kind === "journal") return title && journalTitle(title);
  return kind === "page" ? pageName(title) : title || undefined;
}

/** The names of notes, by document ID. */
export type NoteNames = ReadonlyMap<string, string>;

const inlineTypes: readonly unknown[] = ["contentReference", "link", "text"];

/** The words of a block. A mention, card or embed has the name on screen. */
export function blockText(
  value: unknown,
  names: NoteNames,
  inCode = false,
): string {
  if (Array.isArray(value)) {
    const inline = value.some(
      (item) => isRecord(item) && inlineTypes.includes(item.type),
    );
    return value
      .map((item) => blockText(item, names, inCode))
      .join(inline ? "" : " ");
  }
  if (!isRecord(value)) return "";
  const code = inCode || value.type === "codeBlock";
  if (code) return "";
  if (value.type === "text" && typeof value.text === "string")
    return value.text;
  if (
    value.type === "contentReference" ||
    value.type === "referenceCard" ||
    value.type === "contentEmbed"
  ) {
    const props = zReferenceProps.safeParse(value.props).data;
    if (!props) return "";
    const { documentId, label, targetKind, url } = props;
    if (targetKind === "external") {
      const site = describeExternal(url);
      return label || site?.compactLabel || site?.sourceLabel || "";
    }
    const name = names.get(documentId);
    return (
      (value.type === "contentReference" ? label || name : name || label) ||
      "Referenced note"
    );
  }
  return ["content", "rows", "cells", "children"]
    .map((key) => blockText(value[key], names, code))
    .filter(Boolean)
    .join(" ");
}

export function collectBlock(
  blocks: ReturnType<typeof documentBlocks>,
  blockId?: string,
) {
  if (!blocks) return [];
  type TreeBlock = (typeof blocks)[number];
  const flattened: Array<TreeBlock & { depth: number }> = [];
  const visit = (block: TreeBlock, depth = 0): void => {
    flattened.push({ ...block, depth });
    for (const child of block.children ?? []) visit(child, depth + 1);
  };
  for (const block of blocks) visit(block);
  if (!blockId) return flattened;
  const targetIndex = flattened.findIndex((block) => block.id === blockId);
  if (targetIndex < 0) return [];
  const find = (items: readonly TreeBlock[]): TreeBlock | undefined => {
    for (const item of items) {
      if (item.id === blockId) return item;
      const child = find(item.children ?? []);
      if (child) return child;
    }
    return undefined;
  };
  const target = find(blocks);
  const subtree: Array<TreeBlock & { depth: number }> = [];
  if (target) {
    const visitSubtree = (block: TreeBlock, depth = 0): void => {
      subtree.push({ ...block, depth });
      for (const child of block.children ?? []) visitSubtree(child, depth + 1);
    };
    visitSubtree(target);
  }
  return subtree;
}

export function blockSnippet(
  blocks: ReturnType<typeof documentBlocks>,
  names: NoteNames,
  blockId?: string,
) {
  const selected = collectBlock(blocks, blockId);
  return selected
    .map((block) => blockText(block, names))
    .filter(Boolean)
    .join(" ");
}
