import type { z } from "zod/v4";
import { defineBlock } from "../spec/block";
import {
  escapeHtml,
  escapeMarkdown,
  htmlLink,
  markdownLink,
  safeUrl,
} from "../spec/formats";
import { blockProps } from "./properties";

type Props = z.output<typeof blockProps.file>;
const label = ({ caption, name }: Props, kind: string) =>
  caption || name || kind;
const fallback = (kind: string) => (props: Props) => ({
  href: props.url,
  text: props.caption || props.name || props.url || kind,
});
/** Elsewhere, a file is a link to it. */
const link = (kind: string) => ({
  html: {
    write: ({ props }: { props: Props }) =>
      `<p>${htmlLink(escapeHtml(label(props, kind)), props.url ?? "")}</p>`,
  },
  markdown: {
    write: ({ props }: { props: Props }) =>
      markdownLink(escapeMarkdown(label(props, kind)), props.url ?? ""),
  },
});

/** A player on a page. */
const player = (kind: "video" | "audio") => {
  const { html, markdown } = link(kind);
  const props = (element: Element) => ({
    url: element.getAttribute("src") ?? "",
  });
  return {
    html: { ...html, read: { matches: `${kind}[src]`, props } },
    markdown,
  };
};

export const image = defineBlock("image", {
  content: "none",
  fallback: fallback("image"),
  html: {
    read: {
      matches: "img[src]",
      props: (element) => ({
        caption: element.getAttribute("alt") ?? "",
        url: element.getAttribute("src") ?? "",
      }),
    },
    write({ props }) {
      const url = safeUrl(props.url ?? "");
      const alt = escapeHtml(label(props, "image"));
      return url ? `<img src="${escapeHtml(url)}" alt="${alt}">` : alt;
    },
  },
  markdown: {
    write({ props }) {
      const text = link("image").markdown.write({ props });
      return safeUrl(props.url ?? "") ? `!${text}` : text;
    },
  },
  optionalProps: true,
  props: blockProps.image,
});
export const video = defineBlock("video", {
  ...player("video"),
  content: "none",
  fallback: fallback("video"),
  optionalProps: true,
  props: blockProps.video,
});
export const audio = defineBlock("audio", {
  ...player("audio"),
  content: "none",
  fallback: fallback("audio"),
  optionalProps: true,
  props: blockProps.audio,
});
export const file = defineBlock("file", {
  ...link("file"),
  content: "none",
  fallback: fallback("file"),
  optionalProps: true,
  props: blockProps.file,
});
