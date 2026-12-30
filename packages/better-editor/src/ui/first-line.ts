/** What draws something itself, without text. */
const DRAWN = "img, svg, video, audio, canvas, iframe, input, hr, br";

type Line = { top: number; bottom: number };

/**
 * Where the first line that is drawn in a block begins and ends on screen.
 *
 * It looks at what is there and not at the kind of block, so it is also right
 * for a block that an app adds. Something without text, such as a picture,
 * counts as one line that starts at its top.
 */
export function firstLine(body: HTMLElement): Line {
  const style = getComputedStyle(body);
  const lineHeight = Number.parseFloat(style.lineHeight) || 24;
  // Lower than a line, such as an icon. Text beside it is the line then.
  let small: Line | undefined;
  const parts = document.createTreeWalker(
    body,
    NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT,
  );
  for (let part = parts.nextNode(); part; part = parts.nextNode()) {
    if (part instanceof Text) {
      const start = part.data.search(/\S/);
      if (start < 0) continue;
      const letter = document.createRange();
      letter.setStart(part, start);
      letter.setEnd(part, start + 1);
      const { bottom, height, top } = letter.getBoundingClientRect();
      if (!height) continue;
      const middle = small ? (small.top + small.bottom) / 2 : top;
      return small && (middle < top || middle > bottom)
        ? small
        : { bottom, top };
    }
    if (!(part instanceof Element && part.matches(DRAWN))) continue;
    const { bottom, height, top } = part.getBoundingClientRect();
    if (!height) continue;
    if (height >= lineHeight) return small ?? { bottom: top + lineHeight, top };
    small ??= { bottom, top };
  }
  if (small) return small;
  // Nothing is drawn yet, so this is where its first line will be.
  const top =
    body.getBoundingClientRect().top +
    (Number.parseFloat(style.paddingTop) || 0);
  return { bottom: top + lineHeight, top };
}
