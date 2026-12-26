import type {
  Blockquote,
  List,
  ListItem,
  Paragraph,
  Parents,
  PhrasingContent,
  RootContent,
} from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import { gfmStrikethroughFromMarkdown } from "mdast-util-gfm-strikethrough";
import { gfmTableFromMarkdown } from "mdast-util-gfm-table";
import { gfmTaskListItemFromMarkdown } from "mdast-util-gfm-task-list-item";
import { gfmStrikethrough } from "micromark-extension-gfm-strikethrough";
import { gfmTable } from "micromark-extension-gfm-table";
import { gfmTaskListItem } from "micromark-extension-gfm-task-list-item";
import { defaultBlock } from "../spec/compose";
import {
  type MarkdownBlock,
  type MarkdownNode,
  type MarkdownReader,
  safeUrl,
} from "../spec/formats";
import type { DocumentBlock, InlineContent } from "../spec/reader";
import type { DocumentDefinition } from "../spec/types";

type Parts = Exclude<InlineContent, string>;
type Text = { type: "text"; text: string; styles: Record<string, true> };

/**
 * Read Markdown as blocks. Each block says itself which Markdown it reads.
 *
 * What no block of the definition reads stays as it was written, and so does
 * HTML, so nothing is lost and nothing runs.
 */
export function readMarkdown(
  definition: DocumentDefinition,
  text: string,
  createId: () => string,
): DocumentBlock[] {
  const fallback = defaultBlock(definition).name;
  const formats = definition.flatMap((node) =>
    node.kind === "block" && node.markdown?.read ? [node.markdown] : [],
  );
  const marks = new Set(
    definition.flatMap((mark) => (mark.kind === "mark" ? [mark.name] : [])),
  );
  const source = ({ position }: RootContent) =>
    text.slice(
      position?.start.offset ?? 0,
      position?.end.offset ?? text.length,
    );

  function inline(
    nodes: readonly PhrasingContent[],
    styles: Text["styles"] = {},
  ): Parts {
    const literal = (text: string): Text => ({ styles, text, type: "text" });
    const styled = (mark: string, node: PhrasingContent & Parents) =>
      marks.has(mark)
        ? inline(node.children, { ...styles, [mark]: true })
        : [literal(source(node))];
    return nodes.flatMap((node): Parts => {
      switch (node.type) {
        case "text":
          return [literal(node.value)];
        case "break":
          return [literal("\n")];
        case "inlineCode":
          return marks.has("code")
            ? [{ ...literal(node.value), styles: { ...styles, code: true } }]
            : [literal(source(node))];
        case "strong":
          return styled("bold", node);
        case "emphasis":
          return styled("italic", node);
        case "delete":
          return styled("strike", node);
        case "link": {
          const content = inline(node.children, styles).flatMap((item) =>
            typeof item === "object" && "text" in item ? [item] : [],
          );
          return marks.has("link") && safeUrl(node.url)
            ? [{ content, href: node.url, type: "link" }]
            : content;
        }
        case "html":
          // The cell of a table has no other way to write a line break.
          return [
            literal(/^<br\s*\/?>$/i.test(node.value) ? "\n" : source(node)),
          ];
        default:
          return [literal(source(node))];
      }
    });
  }
  function body([first, ...rest]: readonly RootContent[]) {
    return first?.type === "paragraph"
      ? { children: blocks(rest), content: inline(first.children) }
      : { children: blocks(first ? [first, ...rest] : rest), content: [] };
  }
  /** GitHub wants text behind a checkbox. We also write one without any. */
  function withCheckbox(item: ListItem): ListItem {
    const [first, ...rest] = item.children;
    const box = first && /^\[([ xX])\][ \t]*$/.exec(source(first))?.[1];
    if (first?.type !== "paragraph" || !box) return item;
    return {
      ...item,
      checked: box !== " ",
      children: [{ ...first, children: [] }, ...rest],
    };
  }
  /** Items with a checkbox aren't numbered, so the next one says its number. */
  function listItems({ children, ordered, start }: List) {
    const items = children.map(withCheckbox);
    return items.map((item, index) => {
      const follows =
        index > 0 && typeof items[index - 1]?.checked !== "boolean";
      return {
        ...item,
        ordered: ordered === true,
        ...(ordered && !follows ? { start: (start ?? 1) + index } : {}),
      };
    });
  }
  const reader: MarkdownReader = { blocks, body, inline };
  function read(node: MarkdownNode) {
    for (const format of formats) {
      const found = format.read?.(node, reader);
      if (found) return [found].flat();
    }
  }
  function readNode(node: RootContent): MarkdownBlock[] {
    if (node.type === "list")
      return listItems(node).flatMap(
        (item) => read(item) ?? [{ content: source(item), type: fallback }],
      );
    const alert = node.type === "blockquote" ? alertIn(node) : undefined;
    const found =
      (alert && read(alert)) ??
      (node.type === "listItem" ? undefined : read(node));
    if (found) return found;
    const content =
      node.type === "paragraph" ? inline(node.children) : source(node);
    return [{ content, type: fallback }];
  }
  function blocks(nodes: readonly RootContent[]): MarkdownBlock[] {
    return nodes.flatMap(readNode);
  }

  const identify = ({ children, ...block }: MarkdownBlock): DocumentBlock => ({
    ...block,
    id: createId(),
    ...(children ? { children: children.map(identify) } : {}),
  });
  const { children } = fromMarkdown(text, {
    extensions: [
      gfmStrikethrough({ singleTilde: false }),
      gfmTable(),
      gfmTaskListItem(),
    ],
    mdastExtensions: [
      gfmStrikethroughFromMarkdown(),
      gfmTableFromMarkdown(),
      gfmTaskListItemFromMarkdown(),
    ],
  });
  return blocks(children).map(identify);
}

/** `> [!NOTE]`, the way GitHub writes a callout, without that first line. */
function alertIn({ children }: Blockquote): MarkdownNode | undefined {
  const [first, ...rest] = children;
  if (first?.type !== "paragraph") return;
  const [marker, ...others] = first.children;
  if (marker?.type !== "text") return;
  const match =
    /^\[!(?:note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i.exec(
      marker.value,
    );
  if (!match) return;
  const value = marker.value.slice(match[0].length);
  const text: Paragraph = {
    children: [...(value ? [{ ...marker, value }] : []), ...others],
    type: "paragraph",
  };
  return {
    children: text.children.length ? [text, ...rest] : rest,
    type: "alert",
  };
}
