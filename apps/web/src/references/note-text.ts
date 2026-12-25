import type { documentBlocks } from "@acme/document";
import { isRecord } from "~/lib/is-record";

export function truncate(text: string, max: number) {
  const normalized = text.replace(/\s+/g, " ").trim();
  return normalized.length > max
    ? { text: `${normalized.slice(0, max - 1).trimEnd()}…`, truncated: true }
    : { text: normalized, truncated: false };
}

export function blockText(value: unknown, inCode = false): string {
  if (Array.isArray(value))
    return value.map((item) => blockText(item, inCode)).join(" ");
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
    const { props } = value;
    return isRecord(props) && typeof props.label === "string"
      ? props.label
      : "";
  }
  return ["content", "rows", "cells", "children"]
    .map((key) => blockText(value[key], code))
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
  blockId?: string,
) {
  const selected = collectBlock(blocks, blockId);
  return selected
    .map((block) => blockText(block))
    .filter(Boolean)
    .join(" ");
}
