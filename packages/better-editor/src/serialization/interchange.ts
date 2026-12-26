import {
  backticks,
  codeFence,
  escapeHtml,
  escapeMarkdown,
  htmlLink,
  markdownLink,
  prefixLines,
} from "../spec/formats";
import type {
  DocumentBlock,
  InlineContent,
  TableContent,
} from "../spec/reader";
import { nodeDefinition, readBlock } from "../spec/reader";
import type { DocumentDefinition } from "../spec/types";

/** Text without formatting. Only the text of code is stored like this. */
function plainText(content: InlineContent = "") {
  if (typeof content === "string") return content;
  return content
    .map((item) =>
      typeof item === "string" ? item : "text" in item ? item.text : "",
    )
    .join("");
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
    const { href = "", text } = value;
    return html
      ? htmlLink(escapeHtml(text), href)
      : markdownLink(escapeMarkdown(text), href);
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
          return html
            ? htmlLink(label, item.href)
            : markdownLink(label, item.href);
        }
        const styles = item.styles ?? {};
        let result = inline(item.text, html);
        if (styles.code) {
          if (html) result = `<code>${escapeHtml(item.text)}</code>`;
          else {
            const fence = backticks(item.text, 1);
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
        const text = inline(cell.content, html);
        return html
          ? `<td colspan="${cell.props?.colspan ?? 1}" rowspan="${cell.props?.rowspan ?? 1}">${text}</td>`
          : text;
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
  /** The number of each item of a list, or nothing for other blocks. */
  function numberLists(blocks: readonly DocumentBlock[]) {
    let number: number | undefined;
    return blocks.map((block, index) => {
      const { list } = nodeDefinition(definition, block.type, "block");
      const props = block.props ?? {};
      const joins =
        blocks[index - 1]?.type === block.type && !list?.restarts?.(props);
      number = !list
        ? undefined
        : joins && number !== undefined
          ? number + 1
          : (list.start?.(props) ?? 1);
      return { joins, number };
    });
  }
  function blockText(block: DocumentBlock, html: boolean): string {
    const { content } = block;
    if (content && typeof content === "object" && !Array.isArray(content))
      return table(content, html);
    switch (nodeDefinition(definition, block.type, "block").content) {
      case "table":
        return table(undefined, html);
      case "text":
        return html ? escapeHtml(plainText(content)) : plainText(content);
      case "none":
        return fallback(block.type, "block", block.props, html);
      default:
        return inline(content, html);
    }
  }
  function documentMarkdown(
    blocks: readonly DocumentBlock[],
    options: { compactLists?: boolean } = {},
  ): string {
    const numbers = numberLists(blocks);
    return blocks
      .map((block, index) => {
        const node = nodeDefinition(definition, block.type, "block");
        const { list, markdown } = node;
        const children = documentMarkdown(block.children ?? [], options);
        let text = blockText(block, false);
        if (children && markdown?.wrapsChildren) text += `\n\n${children}`;
        if (markdown?.write)
          text = markdown.write({ props: block.props ?? {}, text });
        else if (node.content === "text") text = codeFence(text);
        if (list)
          text = `${list.ordered ? `${numbers[index]?.number}.` : "-"} ${text}`;
        if (children && !markdown?.wrapsChildren)
          text += `\n${prefixLines(children, "    ")}`;
        if (!index) return text;
        const joins = options.compactLists && list && numbers[index]?.joins;
        return (joins ? "\n" : "\n\n") + text;
      })
      .join("");
  }
  function blockHtml(block: DocumentBlock): string {
    const { content, html, list } = nodeDefinition(
      definition,
      block.type,
      "block",
    );
    const text = blockText(block, true);
    if (html?.write) return html.write({ props: block.props ?? {}, text });
    if (list || content === "table") return text;
    return content === "text"
      ? `<pre><code>${text}</code></pre>`
      : `<p>${text}</p>`;
  }
  /** Lossy, safe interchange HTML, never the authoritative document representation. */
  function documentHtml(blocks: readonly DocumentBlock[]): string {
    const result: string[] = [];
    let open: "ul" | "ol" | undefined;
    const switchTo = (tag: typeof open, attributes = "") => {
      if (open === tag) return;
      if (open) result.push(`</${open}>`);
      if (tag) result.push(`<${tag}${attributes}>`);
      open = tag;
    };
    for (const block of blocks) {
      const { list } = nodeDefinition(definition, block.type, "block");
      const props = block.props ?? {};
      const content = blockHtml(block) + documentHtml(block.children ?? []);
      if (list) {
        const start = list.start?.(props);
        switchTo(
          list.ordered ? "ol" : "ul",
          start === undefined ? "" : ` start="${start}"`,
        );
        const value = list.restarts?.(props) ? ` value="${start ?? 1}"` : "";
        result.push(`<li${value}>${content}</li>`);
      } else {
        switchTo(undefined);
        result.push(content);
      }
    }
    switchTo(undefined);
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
