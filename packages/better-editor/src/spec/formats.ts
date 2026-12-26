import type { ListItem, PhrasingContent, RootContent } from "mdast";
import type { BlockData, InlineContent } from "./reader";

/** A block of a kind that forms lists with the ones next to it. */
export type BlockList<Props = unknown> = {
  /** Number the items instead of marking them with a dot. */
  readonly ordered?: boolean;
  /** Start a new list at this item, although the one above is of its kind. */
  restarts?(props: Props): boolean;
  /** The number of the first item. */
  start?(props: Props): number | undefined;
};
/**
 * What a block holds. The text is already in the format: escaped, and with its
 * marks and links. The text of a block with `content: "text"` is as written.
 */
export type WrittenBlock<Props = unknown> = { props: Props; text: string };

/** GitHub's `> [!NOTE]`, without that line. Without a taker it is a quote. */
type Alert = { type: "alert"; children: RootContent[] };
/**
 * An item of a list. In a list with numbers, the first one has its number, and
 * so has each one after an item with a checkbox.
 */
type Item = ListItem & { ordered: boolean; start?: number };
export type MarkdownNode =
  | Exclude<RootContent, { type: "list" | "listItem" }>
  | Alert
  | Item;
export type MarkdownBlock = BlockData & { children?: MarkdownBlock[] };
export type MarkdownReader = {
  inline(nodes: readonly PhrasingContent[]): InlineContent;
  blocks(nodes: readonly RootContent[]): MarkdownBlock[];
  /** Take the first paragraph as the text, and put the rest inside. */
  body(
    nodes: readonly RootContent[],
  ): Pick<MarkdownBlock, "children" | "content">;
};
export type MarkdownFormat<Props = unknown> = {
  /** Without it, the text alone. The marker of a list is added to it. */
  write?(block: WrittenBlock<Props>): string;
  /** Give `write` the blocks inside as well, as a part of the text. */
  readonly wrapsChildren?: boolean;
  /** The block that a piece of Markdown stands for, or nothing. */
  read?(
    node: MarkdownNode,
    reader: MarkdownReader,
  ): MarkdownBlock | MarkdownBlock[] | undefined;
};
export type HtmlFormat<Props = unknown> = {
  /**
   * Which elements are one of it, when someone pastes from a page or another
   * program. If more blocks take an element, it is the first in the definition.
   */
  readonly read?: {
    /** A CSS selector, such as `h1, h2`. The item of a list is `ul > li`. */
    readonly matches: string;
    /** The properties that the element stands for. */
    props?(element: Element): Props;
  };
  /** Without it, a paragraph, or the inside of an item in a list. */
  write?(block: WrittenBlock<Props>): string;
};

export const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "'": "&#39;", '"': "&quot;", "&": "&amp;", "<": "&lt;", ">": "&gt;" })[
        char
      ] ?? char,
  );
export const escapeMarkdown = (text: string) =>
  text.replace(/[\\`*_[\]<>]/g, "\\$&");

/** The address if a reader may open it, and nothing for `javascript:`. */
export function safeUrl(url: string) {
  const trimmed = url.trim();
  if (
    [...trimmed].some(
      (char) => char.charCodeAt(0) <= 32 || char.charCodeAt(0) === 127,
    ) ||
    trimmed.startsWith("//")
  )
    return "";
  return /^(https?:\/\/|mailto:|\/(?!\/)|#)/i.test(trimmed) ? trimmed : "";
}
/** A link around text that is already HTML. Only the text if it isn't safe. */
export function htmlLink(text: string, href: string) {
  const url = safeUrl(href);
  return url ? `<a href="${escapeHtml(url)}">${text}</a>` : text;
}
/** A link around text that is already Markdown. Only the text if it isn't safe. */
export function markdownLink(text: string, href: string) {
  const url = safeUrl(href).replace(/[<>()]/g, (char) =>
    encodeURIComponent(char),
  );
  return url ? `[${text}](${url})` : text;
}
/** More backticks than the text has in a row. */
export function backticks(text: string, least: number) {
  const runs = text.match(/`+/g) ?? [];
  return "`".repeat(Math.max(least - 1, ...runs.map((run) => run.length)) + 1);
}
export function codeFence(text: string, language = "") {
  const fence = backticks(text, 3);
  return `${fence}${language.replace(/[^\w+-]/g, "")}\n${text}\n${fence}`;
}
/** Put something in front of each line, such as `> ` for a quote. */
export const prefixLines = (text: string, prefix: string) =>
  text
    .split("\n")
    .map((line) => prefix + line)
    .join("\n");
