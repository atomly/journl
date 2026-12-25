import type { DocumentBlock } from "@acme/document";
import { tableRow } from "@acme/document/fixtures";
import { fixtureId } from "./data";

const long =
  "A line that is long enough to wrap on a desktop screen and on a phone, so that a change of its width also changes its height.";

/**
 * One block of almost every type, with text that wraps. References point at the
 * note itself, `documentId`, so they need no other note.
 */
export function blockTypeExamples(documentId: string): DocumentBlock[] {
  const reference = {
    blockId: "",
    documentId,
    label: "This day",
    resolutionToken: "",
    targetKind: "document",
    url: `/pages/${documentId}`,
    version: 1,
  } as const;
  let last = 3000;
  const id = () => fixtureId(++last);
  return [
    { content: long, id: id(), type: "paragraph" },
    {
      content: "A heading",
      id: id(),
      props: { level: 2 },
      type: "heading",
    },
    {
      content: {
        headerRows: 1,
        rows: [
          tableRow("Plan", "Morning", "Noon", "Evening", "Night", "Notes"),
          tableRow("Garden", long, "Water", "Weed", "Rest", long),
        ],
        type: "tableContent",
      },
      id: id(),
      type: "table",
    },
    { content: long, id: id(), type: "bulletListItem" },
    {
      content: long,
      id: id(),
      props: { start: 1 },
      type: "numberedListItem",
    },
    {
      content: long,
      id: id(),
      props: { checked: true },
      type: "checkListItem",
    },
    {
      children: [{ content: long, id: id(), type: "paragraph" }],
      content: "A toggle",
      id: id(),
      type: "toggleListItem",
    },
    {
      children: [{ content: long, id: id(), type: "paragraph" }],
      content: "A toggle heading",
      id: id(),
      props: { isToggleable: true, level: 3 },
      type: "heading",
    },
    { content: long, id: id(), type: "quote" },
    {
      content: "const answer = 42;\nconsole.log(answer);",
      id: id(),
      props: { language: "typescript" },
      type: "codeBlock",
    },
    { id: id(), type: "divider" },
    {
      id: id(),
      props: {
        caption: "A picture",
        name: "icon.png",
        previewWidth: 48,
        url: "/brand/icon-light-48.png",
      },
      type: "image",
    },
    {
      id: id(),
      props: {
        name: "plan.pdf",
        url: "https://assets.example.invalid/plan.pdf",
      },
      type: "file",
    },
    {
      content: [
        { styles: {}, text: "A link to ", type: "text" },
        { props: reference, type: "contentReference" },
      ],
      id: id(),
      type: "paragraph",
    },
    { id: id(), props: reference, type: "contentEmbed" },
    { id: id(), props: reference, type: "referenceCard" },
  ];
}
