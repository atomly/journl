import { Parser } from "htmlparser2";

/**
 * Real pages stay far below this. The parser searches its list of open tags for
 * each new tag, so without a limit a hostile page keeps the server busy for seconds.
 */
const MAX_DEPTH = 1000;
/** An image with a full address, or a file right beside the page. */
const IMAGE_FILE =
  /^(?:https?:\/\/.*|[A-Za-z0-9.-]+)\.(?:apng|bmp|gif|ico|cur|jpe?g|jfif|pjpeg|pjp|png|svg|tiff?|webp)(?:\?[^.]*)?$/;

type TextField =
  | "description"
  | "entryTitle"
  | "heading"
  | "headingLink"
  | "postTitle"
  | "title";

export type PageMetadata = {
  title?: string;
  description?: string;
  image?: string;
  twitterTitle?: string;
  twitterDescription?: string;
  twitterImage?: string;
  linkedData: unknown[];
};

/** Reads what a page says about itself, without building a tree or running anything. */
export function readPageMetadata(html: string): PageMetadata {
  const meta = new Map<string, string[]>();
  const texts = new Map<TextField, string>();
  /** The elements whose text is being read, with the depth they opened at. */
  const reading = new Map<TextField, number>();
  const linkedData: unknown[] = [];
  let firstImage: string | undefined;
  let script: string | undefined;
  let depth = 0;

  function read(field: TextField) {
    if (!reading.has(field)) reading.set(field, depth);
  }

  const parser = new Parser({
    onclosetag(name) {
      if (name === "script" && script !== undefined) {
        const data = parseLinkedData(script);
        if (data !== undefined) linkedData.push(data);
        script = undefined;
      }
      for (const [field, openedAt] of reading)
        if (openedAt === depth) reading.delete(field);
      depth--;
    },
    onopentag(name, attributes) {
      depth++;
      if (depth > MAX_DEPTH) {
        parser.pause();
        return;
      }
      if (name === "meta") {
        const content = attributes.content || attributes.value || "";
        const names = new Set([
          (attributes.property || attributes.name)?.toLowerCase(),
          attributes.name?.toLowerCase(),
          attributes.itemprop && `itemprop:${attributes.itemprop}`,
        ]);
        for (const key of names) {
          if (!key) continue;
          const values = meta.get(key);
          if (values) values.push(content);
          else meta.set(key, [content]);
        }
      } else if (name === "script") {
        if (attributes.type === "application/ld+json") script = "";
      } else if (name === "img") {
        if (attributes.src && IMAGE_FILE.test(attributes.src))
          firstImage ??= attributes.src;
      } else if (name === "title") {
        if (!texts.has("title")) read("title");
      } else if (name === "a" && reading.has("heading")) {
        read("headingLink");
      }
      const classes = attributes.class;
      if (classes) {
        if (/(?:^|\s)post-title(?:\s|$)/.test(classes)) read("postTitle");
        if (/(?:^|\s)entry-title(?:\s|$)/.test(classes)) read("entryTitle");
        if (name === "h1" && /title/i.test(classes)) read("heading");
      }
      if (attributes.id === "description") read("description");
    },
    ontext(text) {
      if (script !== undefined) script += text;
      for (const field of reading.keys())
        texts.set(field, (texts.get(field) ?? "") + text);
    },
  });
  parser.end(html);

  const first = (key: string) => meta.get(key)?.find(Boolean);
  const last = (key: string) => meta.get(key)?.filter(Boolean).at(-1);
  const largest = (key: string, ...sources: string[]) => {
    const urls = sources.map((source) => meta.get(source)).find(Boolean) ?? [];
    const size = (index: number) =>
      Math.max(
        Number(meta.get(`${key}:width`)?.[index]) || 0,
        Number(meta.get(`${key}:height`)?.[index]) || 0,
      );
    return urls
      .map((url, index) => ({ size: size(index), url }))
      .filter(({ url }) => url)
      .slice(0, 10)
      .sort((a, b) => b.size - a.size)[0]?.url;
  };

  return {
    description:
      last("og:description") ||
      first("description") ||
      first("itemprop:description") ||
      texts.get("description"),
    image:
      largest("og:image", "og:image:secure_url", "og:image", "og:image:url") ||
      firstImage,
    linkedData,
    title:
      last("og:title") ||
      texts.get("title") ||
      first("title") ||
      texts.get("postTitle") ||
      texts.get("entryTitle") ||
      texts.get("headingLink") ||
      texts.get("heading"),
    twitterDescription: last("twitter:description"),
    twitterImage: largest(
      "twitter:image",
      "twitter:image",
      "twitter:image:src",
    ),
    twitterTitle: last("twitter:title"),
  };
}

function parseLinkedData(script: string): unknown {
  // Some sites break lines inside strings or escape characters the way
  // JavaScript does (`\x26`). JSON allows neither.
  const json = script
    .replace(/[\r\n]/g, "")
    .replace(/\\x([0-9a-f]{2})/gi, (_, hex: string) =>
      hex === "22" ? '\\"' : String.fromCharCode(Number.parseInt(hex, 16)),
    );
  try {
    return JSON.parse(json);
  } catch {
    return undefined;
  }
}
