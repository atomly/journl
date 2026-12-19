import { z } from "zod/v4";
import type {
  DocumentBlock,
  InlineContent,
  TableContent,
} from "../spec/reader";
import { nodeDefinition, readBlock } from "../spec/reader";
import type { DocumentDefinition } from "../spec/types";

const attributes = z.object({
  caption: z.string().optional(),
  checked: z.boolean().optional(),
  language: z.string().optional(),
  level: z.number().int().min(1).max(6).optional(),
  name: z.string().optional(),
  restart: z.boolean().optional(),
  start: z.number().optional(),
  url: z.string().optional(),
});
function metadata(block: DocumentBlock) {
  return attributes.parse(
    [
      "heading",
      "codeBlock",
      "numberedListItem",
      "checkListItem",
      "image",
      "video",
      "audio",
      "file",
    ].includes(block.type)
      ? (block.props ?? {})
      : {},
  );
}
const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({ "'": "&#39;", '"': "&quot;", "&": "&amp;", "<": "&lt;", ">": "&gt;" })[
        char
      ] ?? char,
  );
const escapeMarkdown = (text: string) => text.replace(/[\\`*_[\]<>]/g, "\\$&");
function safeUrl(url: string) {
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
/** Interchange formats are lossy. Never use them to recover a stored note. */
export function interchange(definition: DocumentDefinition) {
  function fallback(
    name: string,
    kind: "inline" | "block",
    props: unknown,
    html: boolean,
  ) {
    const value = nodeDefinition(definition, name, kind).fallback?.(
      props ?? {},
    );
    if (!value) throw new Error(`Missing fallback for ${name}`);
    const label = value.text;
    const url = safeUrl(value.href ?? "");
    return html
      ? url
        ? `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`
        : escapeHtml(label)
      : url
        ? `[${escapeMarkdown(label)}](${url.replace(/[<>()]/g, (char) => encodeURIComponent(char))})`
        : escapeMarkdown(label);
  }
  function inline(content: InlineContent | undefined, html: boolean): string {
    if (!content) return "";
    if (typeof content === "string")
      return html
        ? escapeHtml(content).replace(/\n/g, "<br>")
        : escapeMarkdown(content);
    return content
      .map((item) => {
        if (typeof item === "string") return inline(item, html);
        if ("props" in item)
          return fallback(item.type, "inline", item.props, html);
        if (item.type === "link") {
          const label = inline(item.content, html);
          const url = safeUrl(item.href);
          return !url
            ? label
            : html
              ? `<a href="${escapeHtml(url)}">${label}</a>`
              : `[${label}](${url.replace(/[<>()]/g, (char) => encodeURIComponent(char))})`;
        }
        const styles = item.styles ?? {};
        let result = inline(item.text, html);
        if (styles.code) {
          if (html) result = `<code>${escapeHtml(item.text)}</code>`;
          else {
            const fence = "`".repeat(
              Math.max(
                0,
                ...(item.text.match(/`+/g) ?? []).map((s) => s.length),
              ) + 1,
            );
            result = `${fence} ${item.text} ${fence}`;
          }
        }
        for (const [key, tag, mark] of [
          ["bold", "strong", "**"],
          ["italic", "em", "*"],
          ["strike", "s", "~~"],
          ["underline", "u", ""],
        ] as const) {
          if (styles[key])
            result = html
              ? `<${tag}>${result}</${tag}>`
              : `${mark}${result}${mark}`;
        }
        return result;
      })
      .join("");
  }
  function table(content: TableContent | undefined, html: boolean): string {
    const rows = content?.rows ?? [];
    const cells = rows.map((row) =>
      row.cells.map((cell) => {
        if (typeof cell === "object" && !Array.isArray(cell)) {
          const text = inline(cell.content, html);
          return html
            ? `<td colspan="${cell.props?.colspan ?? 1}" rowspan="${cell.props?.rowspan ?? 1}">${text}</td>`
            : text;
        }
        const text = inline(cell, html);
        return html ? `<td>${text}</td>` : text;
      }),
    );
    if (html)
      return `<table>${cells.map((row) => `<tr>${row.join("")}</tr>`).join("")}</table>`;
    if (!cells.length) return "";
    const width = Math.max(...cells.map((row) => row.length));
    const rendered = cells.map(
      (row) =>
        `| ${Array.from({ length: width }, (_, i) => (row[i] ?? "").replace(/\|/g, "\\|").replace(/\n/g, "<br>")).join(" | ")} |`,
    );
    rendered.splice(1, 0, `| ${Array(width).fill("---").join(" | ")} |`);
    return rendered.join("\n");
  }
  function blockText(block: DocumentBlock, html: boolean): string {
    const props = metadata(block);
    const node = nodeDefinition(definition, block.type, "block");
    const content = block.content;
    if (content && typeof content === "object" && !Array.isArray(content))
      return table(content, html);
    switch (node.content === "text" ? "codeBlock" : block.type) {
      case "table":
        return table(undefined, html);
      case "divider":
        return html ? "<hr>" : "---";
      case "codeBlock": {
        const text =
          typeof content === "string"
            ? content
            : (content ?? [])
                .map((item) =>
                  typeof item === "string"
                    ? item
                    : "text" in item
                      ? item.text
                      : "",
                )
                .join("");
        if (html) return `<pre><code>${escapeHtml(text)}</code></pre>`;
        const fence = "`".repeat(
          Math.max(2, ...(text.match(/`+/g) ?? []).map((s) => s.length)) + 1,
        );
        return `${fence}${(props.language ?? "").replace(/[^\w+-]/g, "")}\n${text}\n${fence}`;
      }
      case "image":
      case "video":
      case "audio":
      case "file": {
        const url = safeUrl(props.url ?? "");
        const label = props.caption || props.name || block.type;
        if (!url) return html ? escapeHtml(label) : escapeMarkdown(label);
        if (html)
          return block.type === "image"
            ? `<img src="${escapeHtml(url)}" alt="${escapeHtml(label)}">`
            : `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>`;
        return `${block.type === "image" ? "!" : ""}[${escapeMarkdown(label)}](${url.replace(/[<>()]/g, (char) => encodeURIComponent(char))})`;
      }
      default:
        return node.content === "none"
          ? fallback(block.type, "block", block.props, html)
          : inline(content, html);
    }
  }
  function documentMarkdown(
    blocks: readonly DocumentBlock[],
    options: { compactLists?: boolean } = {},
  ): string {
    let ordinal: number | null = null;
    return blocks
      .map((block, index) => {
        const props = metadata(block);
        ordinal =
          block.type === "numberedListItem"
            ? ordinal === null || props.restart
              ? (props.start ?? 1)
              : ordinal + 1
            : null;
        let text = blockText(block, false);
        if (block.type === "heading")
          text = `${"#".repeat(props.level ?? 1)} ${text}`;
        if (block.type === "quote")
          text = text
            .split("\n")
            .map((line) => `> ${line}`)
            .join("\n");
        const marker =
          block.type === "numberedListItem"
            ? `${ordinal}. `
            : block.type === "checkListItem"
              ? `- [${props.checked ? "x" : " "}] `
              : block.type === "bulletListItem" ||
                  block.type === "toggleListItem"
                ? "- "
                : "";
        const children = block.children?.length
          ? documentMarkdown(block.children, options)
          : "";
        const separator =
          index === 0
            ? ""
            : options.compactLists &&
                marker &&
                blocks[index - 1]?.type === block.type &&
                !(block.type === "numberedListItem" && props.restart)
              ? "\n"
              : "\n\n";
        return (
          separator +
          marker +
          text +
          (children
            ? `\n${children
                .split("\n")
                .map((line) => `    ${line}`)
                .join("\n")}`
            : "")
        );
      })
      .join("");
  }
  /** Lossy, safe interchange HTML, never the authoritative document representation. */
  function documentHtml(blocks: readonly DocumentBlock[]): string {
    const result: string[] = [];
    let list: "ul" | "ol" | undefined;
    const closeList = () => {
      if (list) result.push(`</${list}>`);
      list = undefined;
    };
    for (const block of blocks) {
      const props = metadata(block);
      const text = blockText(block, true);
      const children = documentHtml(block.children ?? []);
      const listTag =
        block.type === "numberedListItem"
          ? "ol"
          : ["bulletListItem", "checkListItem", "toggleListItem"].includes(
                block.type,
              )
            ? "ul"
            : undefined;
      if (listTag) {
        if (list !== listTag) {
          closeList();
          list = listTag;
          const start =
            block.type === "numberedListItem" && props.start !== undefined
              ? ` start="${props.start}"`
              : "";
          result.push(`<${list}${start}>`);
        }
        const checkbox =
          block.type === "checkListItem"
            ? `<input type="checkbox" disabled${props.checked ? " checked" : ""}> `
            : "";
        const value =
          block.type === "numberedListItem" && props.restart
            ? ` value="${props.start ?? 1}"`
            : "";
        result.push(`<li${value}>${checkbox}${text}${children}</li>`);
      } else {
        closeList();
        const tag =
          block.type === "heading"
            ? `h${props.level ?? 1}`
            : block.type === "quote"
              ? "blockquote"
              : "p";
        const own = ["table", "divider", "codeBlock", "image"].includes(
          block.type,
        )
          ? text
          : `<${tag}>${text}</${tag}>`;
        result.push(own + children);
      }
    }
    closeList();
    return result.join("\n");
  }
  const read = (blocks: readonly unknown[]) =>
    blocks.map((block) => readBlock(definition, block));
  return {
    html: (blocks: readonly unknown[]) => documentHtml(read(blocks)),
    markdown: (
      blocks: readonly unknown[],
      options?: { compactLists?: boolean },
    ) => documentMarkdown(read(blocks), options),
  };
}
