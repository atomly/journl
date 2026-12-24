import { Fragment, type ResolvedPos, Slice } from "@tiptap/pm/model";
import type { Blockquote, PhrasingContent, RootContent } from "mdast";
import { fromMarkdown } from "mdast-util-from-markdown";
import type { IdFactory } from "../engine/identity";
import { safeEditorUrl } from "../engine/schema";
import type { DocumentBlock, InlineContent } from "../spec/reader";
import { AdapterReadError, encodeBlocks } from "./tiptap";

type Text = {
  type: "text";
  text: string;
  styles: { bold?: boolean; italic?: boolean; code?: boolean };
};

/** CommonMark parsing belongs to micromark/remark's parser. This adapter only
 * maps supported syntax into BetterEditor blocks; raw HTML is inert authored text. */
export function markdownClipboard(
  text: string,
  context: ResolvedPos,
  createId: IdFactory,
): Slice {
  const schema = context.doc.type.schema;
  // Single-line input, code and table cells keep their literal text semantics.
  if (
    !/[\r\n]/.test(text) ||
    ["codeBlock", "tableParagraph"].includes(context.parent.type.name)
  ) {
    return new Slice(
      text ? Fragment.from(schema.text(text, context.marks())) : Fragment.empty,
      0,
      0,
    );
  }
  const raw = (node: {
    position?: { start: { offset?: number }; end: { offset?: number } };
  }) =>
    text.slice(
      node.position?.start.offset ?? 0,
      node.position?.end.offset ?? text.length,
    );
  const inlines = (
    nodes: PhrasingContent[],
    styles: Text["styles"] = {},
  ): Exclude<InlineContent, string> =>
    nodes.flatMap((node): Exclude<InlineContent, string> => {
      switch (node.type) {
        case "text":
          return [{ styles, text: node.value, type: "text" }];
        case "break":
          return [{ styles, text: "\n", type: "text" }];
        case "inlineCode":
          return [
            {
              styles: { ...styles, code: true },
              text: node.value,
              type: "text",
            },
          ];
        case "strong":
          return inlines(node.children, { ...styles, bold: true });
        case "emphasis":
          return inlines(node.children, { ...styles, italic: true });
        case "link": {
          const content = inlines(node.children, styles).flatMap(
            (item): Text[] =>
              typeof item === "object" && "text" in item ? [item] : [],
          );
          return safeEditorUrl(node.url)
            ? [{ content, href: node.url, type: "link" }]
            : content;
        }
        default:
          return [{ styles, text: raw(node), type: "text" }];
      }
    });
  const block = (data: Omit<DocumentBlock, "id">) => ({
    ...data,
    id: createId(),
  });
  /** `> [!NOTE]`, the way GitHub writes a callout. */
  const alert = (node: Blockquote): DocumentBlock | undefined => {
    const [first, ...rest] = node.children;
    const marker = first?.type === "paragraph" && first.children[0];
    if (!marker || marker.type !== "text") return;
    const match =
      /^\[!(?:note|tip|important|warning|caution)\][ \t]*(?:\n|$)/i.exec(
        marker.value,
      );
    if (!match) return;
    const text = { ...marker, value: marker.value.slice(match[0].length) };
    const content = [...(text.value ? [text] : []), ...first.children.slice(1)];
    // The text can also start in a paragraph of its own.
    const [next] = rest;
    if (!content.length && next?.type === "paragraph") {
      content.push(...next.children);
      rest.shift();
    }
    return block({
      children: blocks(rest),
      content: inlines(content),
      type: "callout",
    });
  };
  const blocks = (nodes: RootContent[]): DocumentBlock[] =>
    nodes.flatMap((node): DocumentBlock[] => {
      switch (node.type) {
        case "paragraph":
          return [
            block({ content: inlines(node.children), type: "paragraph" }),
          ];
        case "heading":
          return [
            block({
              content: inlines(node.children),
              props: { level: node.depth },
              type: "heading",
            }),
          ];
        case "code":
          return [
            block({
              content: node.value,
              props: { language: node.lang || "auto" },
              type: "codeBlock",
            }),
          ];
        case "thematicBreak":
          return [block({ type: "divider" })];
        case "blockquote": {
          const callout = schema.nodes.callout && alert(node);
          if (callout) return [callout];
          return blocks(node.children).map((item) =>
            item.type === "paragraph" ? { ...item, type: "quote" } : item,
          );
        }
        case "list":
          return node.children.map((item, index) => {
            const [first, ...rest] = item.children;
            return block({
              type: node.ordered ? "numberedListItem" : "bulletListItem",
              ...(node.ordered && index === 0
                ? { props: { start: node.start ?? 1 } }
                : {}),
              children: blocks(
                first?.type === "paragraph" ? rest : item.children,
              ),
              content:
                first?.type === "paragraph" ? inlines(first.children) : [],
            });
          });
        case "definition":
          return [];
        default:
          return [block({ content: raw(node), type: "paragraph" })];
      }
    });
  const result = blocks(fromMarkdown(text).children);
  try {
    return new Slice(encodeBlocks(result, schema).content, 0, 0);
  } catch (error) {
    if (!(error instanceof AdapterReadError)) throw error;
    // Unsupported Markdown remains editable as the original source.
    return new Slice(Fragment.from(schema.text(text, context.marks())), 0, 0);
  }
}
