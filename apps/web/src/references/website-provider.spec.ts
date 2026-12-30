import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { beforeEach, expect, test, vi } from "vitest";
import { extractWebsiteMetadata, websiteProvider } from "./website-provider";

const network = vi.hoisted(() => ({ destination: vi.fn(), html: vi.fn() }));
vi.mock("./public-web-fetch", async (original) => ({
  ...(await original<typeof import("./public-web-fetch")>()),
  publicWebDestination: network.destination,
  readPublicHtml: network.html,
}));
beforeEach(() => {
  network.html.mockReset();
  network.destination.mockReset();
  network.destination.mockResolvedValue({});
});
test("extracts standard metadata and entities without executing scripts", async () => {
  expect(
    await extractWebsiteMetadata(
      `<title>Fallback</title><meta content="A &amp; B" property="og:title"><meta name="description" content="Useful &quot;details&quot;"><meta property="og:image" content="/thumbnail.png"><script>throw new Error('execute')</script>`,
      "https://example.com/article",
    ),
  ).toEqual({
    excerpt: 'Useful "details"',
    imageUrl: "https://example.com/thumbnail.png",
    title: "A & B",
  });
});
test("reads body JSON-LD and ignores malformed JSON-LD", async () => {
  expect(
    await extractWebsiteMetadata(
      '<html><head></head><body><script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"Structured article","description":"Body details"}</script></body></html>',
      "https://example.com",
    ),
  ).toMatchObject({ excerpt: "Body details", title: "Structured article" });
  expect(
    await extractWebsiteMetadata(
      '<title>Fallback</title><script type="application/ld+json">{bad json</script>',
      "https://example.com",
    ),
  ).toMatchObject({ title: "Fallback" });
});
test("discards unsafe images and rechecks public image DNS", async () => {
  expect(
    await extractWebsiteMetadata(
      '<title>Public</title><meta property="og:image" content="http://127.0.0.1/private">',
      "https://example.com",
    ),
  ).toEqual({ title: "Public" });
  network.html.mockResolvedValue({
    html: '<title>Public</title><meta property="og:image" content="https://images.example.com/a.png">',
    url: "https://example.com",
  });
  network.destination.mockRejectedValue(new Error("Private destination"));
  expect(
    await websiteProvider.resolve(
      new URL("https://example.com"),
      { ownerId: "a" },
      new AbortController().signal,
    ),
  ).toEqual({ title: "Public" });
  expect(network.destination).toHaveBeenCalledWith(
    "https://images.example.com/a.png",
    expect.any(AbortSignal),
  );
});

test("keeps Twitter and JSON-LD graph fallbacks and resolves relative images", async () => {
  expect(
    await extractWebsiteMetadata(
      '<meta name="twitter:title" content="Twitter title"><meta name="twitter:description" content="Twitter description"><meta name="twitter:image" content="../image.png">',
      "https://example.com/article/entry",
    ),
  ).toEqual({
    excerpt: "Twitter description",
    imageUrl: "https://example.com/image.png",
    title: "Twitter title",
  });
  expect(
    await extractWebsiteMetadata(
      '<script type="application/ld+json">{"@graph":[{"@type":"Article","headline":"Graph article","description":"Graph details","image":{"url":"/graph.png"}}]}</script>',
      "https://example.com",
    ),
  ).toEqual({
    excerpt: "Graph details",
    imageUrl: "https://example.com/graph.png",
    title: "Graph article",
  });
});

test("Open Graph metadata wins over competing HTML, Twitter and JSON-LD values", async () => {
  expect(
    await extractWebsiteMetadata(
      '<title>HTML title</title><meta property="og:title" content="OG title"><meta property="og:description" content="OG details"><meta property="og:image" content="/og.png"><meta name="twitter:title" content="Twitter title"><script type="application/ld+json">{"headline":"Structured title","description":"Structured details"}</script>',
      "https://example.com",
    ),
  ).toEqual({
    excerpt: "OG details",
    imageUrl: "https://example.com/og.png",
    title: "OG title",
  });
});

test("empty or metadata-free HTML returns no enrichment", async () => {
  expect(await extractWebsiteMetadata("", "https://example.com")).toBeNull();
  expect(
    await extractWebsiteMetadata(
      "<html><body></body></html>",
      "https://example.com",
    ),
  ).toBeNull();
});

test.each([
  ['<meta name="title" content="Named title">', { title: "Named title" }],
  [
    '<article><h2 class="post-title"><b>Post</b> title</h2>Text</article>',
    { title: "Post title" },
  ],
  ['<h2 class="big entry-title">Entry title</h2>', { title: "Entry title" }],
  [
    '<h1 class="pageTitle">Read: <a>Linked title</a></h1>',
    { title: "Linked title" },
  ],
  ['<h1 class="pageTitle">Heading title</h1>', { title: "Heading title" }],
  [
    '<meta itemprop="description" content="Item details">',
    { excerpt: "Item details" },
  ],
  [
    '<div id="description"><p>Details in</p> <p>the page</p></div><p>More</p>',
    { excerpt: "Details in the page" },
  ],
  [
    '<img src="/icon"><img src="https://example.com/a.png?w=2"><img src="https://example.com/b.png">',
    { imageUrl: "https://example.com/a.png?w=2" },
  ],
  ['<img src="logo.gif">', { imageUrl: "https://example.com/logo.gif" }],
])("falls back to what the page shows: %s", async (html, metadata) => {
  expect(await extractWebsiteMetadata(html, "https://example.com")).toEqual(
    metadata,
  );
});

test("the page title wins over Twitter and over titles inside the page", async () => {
  expect(
    await extractWebsiteMetadata(
      '<title>Page &amp; title</title><meta name="twitter:title" content="Twitter title"><svg><title>Icon</title></svg><h1 class="title">Heading</h1>',
      "https://example.com",
    ),
  ).toEqual({ title: "Page & title" });
});

test("takes the largest Open Graph image and prefers secure addresses", async () => {
  const sized = (property: string, url: string, width: number) =>
    `<meta property="${property}" content="${url}"><meta property="og:image:width" content="${width}">`;
  expect(
    await extractWebsiteMetadata(
      sized("og:image", "/small.png", 200) +
        sized("og:image", "/large.png", 1200),
      "https://example.com",
    ),
  ).toEqual({ imageUrl: "https://example.com/large.png" });
  expect(
    await extractWebsiteMetadata(
      '<meta property="og:image" content="http://example.com/a.png"><meta property="og:image:secure_url" content="https://example.com/a.png">',
      "https://example.com",
    ),
  ).toEqual({ imageUrl: "https://example.com/a.png" });
});

test("reads JSON-LD with line breaks and JavaScript escapes in its strings", async () => {
  expect(
    await extractWebsiteMetadata(
      '<script type="application/ld+json">{"headline":"Salt \\x26\n \\x22pepper\\x22"}</script>',
      "https://example.com",
    ),
  ).toEqual({ title: 'Salt & "pepper"' });
});

// The size that readPublicHtml accepts at most.
const fill = (part: string, size = 256 * 1024) =>
  part.repeat(Math.floor(size / part.length));
test.each([
  ["very deep nesting", fill("<b>")],
  ["deep nesting with end tags that match nothing", fill("<b></x>")],
  [
    "deep nesting, then paragraph ends",
    fill("<b>", 128 * 1024) + fill("</p>", 128 * 1024),
  ],
  ["tens of thousands of meta tags", fill('<meta name=a content="">')],
  ["many Open Graph images", fill('<meta name=og:image content="a">')],
  ["a title that never ends", `<title>${fill("a &amp; ")}`],
  ["linked data that never ends", fill('<script type="application/ld+json">[')],
])("finishes fast on %s", async (_name, html) => {
  await extractWebsiteMetadata("<title>Warm up</title>", "https://example.com");
  // Processor time, so that a busy machine doesn't change the result.
  const start = process.cpuUsage();
  const metadata = await extractWebsiteMetadata(
    `<meta property="og:title" content="Known">${html}`,
    "https://example.com",
  );
  // Without the depth limit, the slowest of these takes more than four seconds.
  expect(process.cpuUsage(start).user / 1000).toBeLessThan(1000);
  expect(metadata?.title).toBe("Known");
});

test("the installed parser loads in Node without require(esm) and without Vite", () => {
  const result = spawnSync(
    process.execPath,
    [
      "--no-experimental-require-module",
      "--input-type=module",
      "-e",
      `
    import { Parser } from "htmlparser2";
    new Parser({ ontext: (text) => process.stdout.write(text) }).end("<title>Runtime check</title>");
  `,
    ],
    {
      cwd: fileURLToPath(new URL("../../", import.meta.url)),
      encoding: "utf8",
      timeout: 10000,
    },
  );
  expect(result.status, result.stderr).toBe(0);
  expect(result.stdout).toBe("Runtime check");
});
