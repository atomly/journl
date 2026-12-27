import emojibase from "emojibase-data/en/data.json";

/** Newer ones than this still show as an empty box on many devices. */
const NEWEST_VERSION = 16;

/** The group of skin tones and other parts that aren't emoji by themselves. */
const PARTS = 2;

/** Every emoji in the usual order. It's big, so load it only when needed. */
export const emoji = emojibase
  .filter(
    ({ group, version }) =>
      group !== undefined && group !== PARTS && version <= NEWEST_VERSION,
  )
  .map(({ emoji, label, tags }) => ({
    icon: emoji,
    label,
    words: tags?.join(" ") ?? "",
  }));
