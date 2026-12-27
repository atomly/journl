import type { IdFactory } from "../engine/identity";
import type { DocumentDefinition, NodeDefinition } from "../spec/types";
import { blockForElement, lineElements, propsFromElement } from "./html-read";

/** Elements that only hold others, unless a block reads them. */
const containers = new Set(
  "DIV ARTICLE SECTION MAIN HEADER FOOTER BLOCKQUOTE".split(" "),
);
const blocksInside = "p,h1,h2,h3,h4,h5,h6,blockquote";

/** Take away what a page doesn't show, so that it can't become an empty line. */
function removeHidden(root: DocumentFragment) {
  const hidden: Node[] = [
    ...root.querySelectorAll(
      "style,script,title,meta,link,br.Apple-interchange-newline",
    ),
  ];
  const comments = document.createTreeWalker(root, NodeFilter.SHOW_COMMENT);
  while (comments.nextNode()) hidden.push(comments.currentNode);
  for (const node of hidden) node.parentNode?.removeChild(node);
}

const inlineElements = "a,b,strong,i,em,u,s,del,ins,font,span,code,small,mark";
const blockElements =
  "p,h1,h2,h3,h4,h5,h6,pre,table,hr,blockquote,ul,ol,li,div,article,section,main,header,footer";

/**
 * Take away inline elements around blocks, such as the `<b>` that Google Docs
 * puts around everything. What one means, such as a link, goes to the text.
 */
function unwrapBlocks(root: DocumentFragment) {
  const wrappers = [...root.querySelectorAll(inlineElements)].filter(
    (element) => element.querySelector(blockElements),
  );
  for (const wrapper of wrappers.reverse()) {
    const push = (parent: Element) => {
      let copy: Node | undefined;
      for (const node of [...parent.childNodes]) {
        if (
          node instanceof HTMLElement &&
          (node.matches(blockElements) || node.querySelector(blockElements))
        ) {
          copy = undefined;
          push(node);
        } else if (copy || node.textContent?.trim()) {
          if (!copy) {
            copy = wrapper.cloneNode();
            parent.insertBefore(copy, node);
          }
          copy.appendChild(node);
        }
      }
    };
    push(wrapper);
    wrapper.replaceWith(...wrapper.childNodes);
  }
}

/** The styles of an inline element. Those of a block are left out. */
const inlineStyles = (element: Element): Partial<CSSStyleDeclaration> =>
  element instanceof HTMLElement &&
  element.matches(`${inlineElements},strike`) &&
  !element.querySelector(blockElements)
    ? element.style
    : {};

/**
 * Write bold, italic, underlined and struck text with the elements that the
 * editor reads. Google Docs writes them as styles, and Word as `<b>` and `<i>`.
 *
 * Styles of a whole block are left out. They say how that page draws a heading,
 * not what somebody made bold.
 */
function readFormats(root: DocumentFragment) {
  const texts: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (walker.nextNode())
    if (walker.currentNode instanceof Text) texts.push(walker.currentNode);

  const formatted = texts.map((text) => {
    let bold: boolean | undefined;
    let italic: boolean | undefined;
    let underline = false;
    let strike = false;
    let element = text.parentElement;
    for (; element; element = element.parentElement) {
      const { fontStyle, fontWeight, textDecoration, textDecorationLine } =
        inlineStyles(element);
      const lines = `${textDecoration} ${textDecorationLine}`;
      const isInLink = element.closest("a") !== null;
      // The closest element decides, and its style counts more than its name.
      if (fontWeight)
        bold ??= /^bold/.test(fontWeight) || Number(fontWeight) >= 600;
      else if (element.matches("b,strong")) bold ??= true;
      if (fontStyle) italic ??= /^(italic|oblique)/.test(fontStyle);
      else if (element.matches("i,em")) italic ??= true;
      underline ||=
        element.matches("u") ||
        // Every link in Google Docs has this style.
        (lines.includes("underline") && !isInLink);
      strike ||=
        element.matches("s,del,strike") || lines.includes("line-through");
    }
    const names = [
      ...(bold ? ["strong"] : []),
      ...(italic ? ["em"] : []),
      ...(underline ? ["u"] : []),
      ...(strike ? ["s"] : []),
    ];
    return { names, text };
  });
  for (const element of root.querySelectorAll("b,strong,i,em,u,s,del,strike"))
    element.replaceWith(...element.childNodes);
  for (const { names, text } of formatted)
    for (const name of names) {
      const format = document.createElement(name);
      text.replaceWith(format);
      format.append(text);
    }
}

/** Leave only items, and the blocks that nested lists became, in a list. Loose
 * text gets an item and a wrapper around items goes away, so nothing is lost. */
function tidyList(list: Element) {
  let loose: Element | undefined;
  const tidy = (node: ChildNode) => {
    const element = node instanceof HTMLElement ? node : undefined;
    if (
      element?.tagName === "LI" ||
      element?.hasAttribute("data-better-editor-block")
    )
      loose = undefined;
    else if (element?.querySelector("li,[data-better-editor-block]")) {
      const inside = [...element.childNodes];
      element.replaceWith(...inside);
      inside.forEach(tidy);
    } else if (element?.tagName === "IMG" || node.textContent?.trim()) {
      if (!loose) {
        loose = document.createElement("li");
        node.before(loose);
      }
      loose.append(node);
    } else node.remove();
  };
  [...list.childNodes].forEach(tidy);
}

/** The element that holds the children of a block, made when it has none. */
function childrenOf(wrapper: Element): Element {
  const last = wrapper.lastElementChild;
  if (last?.hasAttribute("data-better-editor-children")) return last;
  const children = document.createElement("div");
  children.dataset.betterEditorChildren = "";
  wrapper.append(children);
  return children;
}

/** Put a body in a block of its own. */
function wrap(body: Element, createId: IdFactory): Element {
  const wrapper = document.createElement("div");
  wrapper.dataset.betterEditorBlock = "";
  wrapper.dataset.blockId = createId();
  body.replaceWith(wrapper);
  wrapper.append(body);
  return wrapper;
}

/** Make this body the kind of block that another element stands for. */
function mark(body: Element, kind: NodeDefinition, element: Element) {
  body.setAttribute("data-better-editor-body", kind.name);
  const props = propsFromElement(kind, element);
  if (props !== undefined)
    body.setAttribute("data-better-editor-attrs", JSON.stringify({ props }));
}

/**
 * Whether this editor copied text from inside one block. ProseMirror writes it
 * without the block around it, and says that it is open at both ends, so that
 * it joins the line where it is pasted.
 */
function isPartOfText(root: DocumentFragment, definition: DocumentDefinition) {
  const body = root.querySelector(
    '[data-better-editor-body][data-pm-slice]:not([data-pm-slice^="0 0"])',
  );
  const kind = body && blockForElement(definition, body);
  return kind?.content === "inline" || kind?.content === "text";
}

/** Give external HTML blocks explicit siblings while retaining authored lists.
 * ProseMirror still parses marks, links, filtering and insertion. */
export function normalizePastedHTML(
  html: string,
  definition: DocumentDefinition,
  createId: IdFactory,
): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  const isOwned =
    template.content.querySelector("[data-better-editor-block]") !== null ||
    isPartOfText(template.content, definition);
  if (!isOwned) {
    removeHidden(template.content);
    unwrapBlocks(template.content);
    readFormats(template.content);
  }
  for (const list of [
    ...template.content.querySelectorAll("ul,ol"),
  ].reverse()) {
    const result = document.createDocumentFragment();
    tidyList(list);
    for (const item of [...list.children]) {
      // Google Docs and Word put a nested list beside the item it belongs to.
      if (item.hasAttribute("data-better-editor-block")) {
        const parent = result.lastElementChild;
        if (parent) childrenOf(parent).append(item);
        else result.append(item);
        continue;
      }
      const body = document.createElement("p");
      const kind = blockForElement(definition, item);
      if (kind) mark(body, kind, item);
      const nested: ChildNode[] = [];
      const append = (child: ChildNode) => {
        if (
          child instanceof HTMLElement &&
          child.hasAttribute("data-better-editor-block")
        )
          nested.push(child);
        else if (child instanceof HTMLElement && child.tagName === "P") {
          if (body.childNodes.length)
            body.append(document.createTextNode("\n"));
          body.append(...child.childNodes);
        } else if (
          child instanceof HTMLElement &&
          ["DIV", "SECTION", "ARTICLE"].includes(child.tagName)
        ) {
          for (const inside of [...child.childNodes]) append(inside);
        } else body.append(child);
      };
      for (const child of [...item.childNodes]) append(child);
      result.append(body);
      const wrapper = wrap(body, createId);
      if (nested.length) childrenOf(wrapper).append(...nested);
    }
    list.replaceWith(result);
  }
  /** The kind of block whose text this element holds. */
  const textKind = (element: Element) => {
    const kind = blockForElement(definition, element);
    return kind?.content === "none" ? undefined : kind;
  };
  /** Whether it holds text, a line break, or a block without text. */
  const isVisible = (node: Node) =>
    Boolean(node.textContent?.trim()) ||
    (node instanceof HTMLElement &&
      [node, ...node.querySelectorAll("*")].some(
        (element) =>
          ["BR", "IMG"].includes(element.tagName) ||
          blockForElement(definition, element)?.content === "none",
      ));
  // ProseMirror can fit a following paragraph into the previous block's child
  // group. Give external semantic blocks explicit sibling wrappers instead.
  const normalize = (container: Element | DocumentFragment) => {
    for (const node of [...container.children]) {
      if (node.hasAttribute("data-better-editor-block")) continue;
      const kind = textKind(node);
      if (lineElements.has(node.tagName)) wrap(node, createId);
      else if (kind?.content === "inline" && node.querySelector(blocksInside)) {
        // Each paragraph in it is one. Other blocks in it stay what they are.
        normalize(node);
        for (const { firstElementChild: body } of node.children)
          if (body && blockForElement(definition, body)?.default)
            mark(body, kind, node);
        node.replaceWith(...node.childNodes);
      } else if (kind) {
        mark(node, kind, node);
        wrap(node, createId);
      } else if (containers.has(node.tagName)) {
        normalize(node);
        node.replaceWith(...node.childNodes);
      }
    }
    // Inline fragments next to block elements also need their own sibling body.
    let pending: ChildNode[] = [];
    const flush = () => {
      if (pending.some(isVisible)) {
        const body = document.createElement("p");
        pending[0]?.before(body);
        body.append(...pending);
        wrap(body, createId);
      } else for (const node of pending) node.remove();
      pending = [];
    };
    for (const node of [...container.childNodes]) {
      if (
        node instanceof HTMLElement &&
        node.hasAttribute("data-better-editor-block")
      )
        flush();
      else pending.push(node);
    }
    flush();
  };
  if (
    !isOwned &&
    [...template.content.querySelectorAll("*")].some(
      (element) =>
        containers.has(element.tagName) ||
        lineElements.has(element.tagName) ||
        textKind(element),
    )
  )
    normalize(template.content);
  // A single paragraph is an inline rich-text insertion. Keep ProseMirror's
  // open slice so it joins the destination instead of splitting it into blocks.
  if (!isOwned && template.content.childElementCount === 1) {
    const wrapper = template.content.firstElementChild;
    const body = wrapper?.firstElementChild;
    if (
      wrapper?.hasAttribute("data-better-editor-block") &&
      wrapper.childElementCount === 1 &&
      body?.tagName === "P" &&
      !body.hasAttribute("data-better-editor-body") &&
      blockForElement(definition, body)?.default
    )
      return body.outerHTML;
  }
  if (
    template.content.querySelector("[data-better-editor-block]") &&
    !template.content.querySelector("[data-pm-slice]")
  )
    template.content.firstElementChild?.setAttribute("data-pm-slice", "0 0 []");
  return template.innerHTML;
}
