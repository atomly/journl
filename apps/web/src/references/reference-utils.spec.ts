import { getPlainUrlForAutomaticReference } from "@acme/references";
import { describe, expect, test } from "vitest";
import {
  classifyInternalUrl,
  extractReferenceOccurrences,
  getTargetKey,
  normalizeExternalUrl,
} from "./reference-utils";

const appUrl = "https://journl.example";
const pageId = "36b06f18-6e7f-4b9e-9139-773f1f47baac";
const workspaceId = "5f3dbb1c-2a5e-4d5e-9d0c-7f8e3f1b2a10";

describe("reference URL handling", () => {
  test("automatically converts only an unselected plain URL", () => {
    expect(
      getPlainUrlForAutomaticReference({
        html: "",
        selectionEmpty: true,
        text: "https://github.com/atomly/journl/issues/291",
      }),
    ).toBe("https://github.com/atomly/journl/issues/291");
    expect(
      getPlainUrlForAutomaticReference({
        html: '<a href="https://example.com">example</a>',
        selectionEmpty: true,
        text: "https://example.com",
      }),
    ).toBeNull();
    expect(
      getPlainUrlForAutomaticReference({
        html: "",
        selectionEmpty: false,
        text: "https://example.com",
      }),
    ).toBeNull();
  });
  test("recognizes only exact trusted canonical routes and real dates", () => {
    expect(
      classifyInternalUrl(`/w/${workspaceId}/pages/${pageId}`, [], appUrl),
    ).toEqual({
      entityId: pageId,
      kind: "page",
      workspaceId,
    });
    expect(
      classifyInternalUrl(
        `/w/${workspaceId}/pages/${pageId}#block=${pageId}`,
        [],
        appUrl,
      ),
    ).toEqual({ blockId: pageId, entityId: pageId, kind: "page", workspaceId });
    expect(
      classifyInternalUrl(
        `/w/${workspaceId}/pages/${pageId}#heading`,
        [],
        appUrl,
      ),
    ).toBeNull();
    expect(
      classifyInternalUrl(
        `https://evil-journl.example/w/${workspaceId}/pages/${pageId}`,
        [],
        appUrl,
      ),
    ).toBeNull();
    expect(
      classifyInternalUrl(`/w/${workspaceId}/journal/2025-02-30`, [], appUrl),
    ).toBeNull();
    expect(
      classifyInternalUrl(`/w/${workspaceId}/journal/2024-02-29`, [], appUrl),
    ).toEqual({
      date: "2024-02-29",
      kind: "journal",
      workspaceId,
    });
    expect(
      classifyInternalUrl(
        `https://preview.example/w/${workspaceId}/pages/${pageId}`,
        ["https://preview.example"],
        appUrl,
      ),
    ).toEqual({ entityId: pageId, kind: "page", workspaceId });
  });

  test("a note link needs the ID of its workspace", () => {
    for (const path of [
      `/pages/${pageId}`,
      "/journal/2026-01-15",
      `/w/work/pages/${pageId}`,
      `/w/${workspaceId}/folders/${pageId}`,
      `https://external.example/w/${workspaceId}/journal/2026-01-15`,
    ])
      expect(classifyInternalUrl(path, [], appUrl)).toBeNull();
  });

  test("normalizes external identity without equating query or fragment variants", () => {
    expect(normalizeExternalUrl("https://EXAMPLE.com:443/a#one")).toBe(
      "https://example.com/a",
    );
    expect(
      getTargetKey({ kind: "external", url: "https://example.com/a#one" }),
    ).toBe(
      getTargetKey({ kind: "external", url: "https://example.com/a#two" }),
    );
    expect(
      getTargetKey({ kind: "external", url: "https://example.com/a?x=1" }),
    ).not.toBe(
      getTargetKey({ kind: "external", url: "https://example.com/a?x=2" }),
    );
    expect(normalizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(normalizeExternalUrl("https://user:pass@example.com/")).toBeNull();
  });
});

test("extracts explicit references and nested links but skips code and target content", () => {
  const occurrences = extractReferenceOccurrences(
    {
      code: {
        content: [{ href: "https://ignored.example", type: "link" }],
        type: "codeBlock",
      },
      content: [
        {
          props: {
            blockId: "",
            documentId: pageId,
            label: "",
            targetKind: "document",
            url: `/pages/${pageId}`,
            version: 1,
          },
          type: "contentReference",
        },
        {
          content: [{ text: "Entry", type: "text" }],
          href: `/w/${workspaceId}/journal/2024-02-29`,
          type: "link",
        },
      ],
      rows: [
        {
          cells: [
            {
              content: [
                { href: "https://github.com/atomly/journl", type: "link" },
              ],
              type: "tableCell",
            },
          ],
        },
      ],
      targetContent: [
        {
          props: {
            blockId: "",
            documentId: pageId,
            label: "",
            targetKind: "document",
            url: "",
            version: 1,
          },
          type: "contentReference",
        },
      ],
    },
    { baseUrl: appUrl },
  );
  expect(occurrences).toHaveLength(3);
  expect(occurrences.map((item) => item.presentation)).toEqual([
    "badge",
    "link",
    "link",
  ]);
  expect(occurrences[1]?.route).toEqual({
    date: "2024-02-29",
    kind: "journal",
    workspaceId,
  });
  expect(occurrences[2]?.target).toEqual({
    kind: "external",
    url: "https://github.com/atomly/journl",
  });
});
