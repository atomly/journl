import { defineBlock } from "../spec/block";
import { blockProps } from "./properties";

export const image = defineBlock("image", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "image",
  }),
  optionalProps: true,
  props: blockProps.image,
});
export const video = defineBlock("video", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "video",
  }),
  optionalProps: true,
  props: blockProps.video,
});
export const audio = defineBlock("audio", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "audio",
  }),
  optionalProps: true,
  props: blockProps.audio,
});
export const file = defineBlock("file", {
  content: "none",
  fallback: (p) => ({
    href: p.url,
    text: p.caption || p.name || p.url || "file",
  }),
  optionalProps: true,
  props: blockProps.file,
});
