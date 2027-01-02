import { createSyntaxHighlighting } from "@acme/better-editor/engine/code-block";
import { documentExtensions } from "@acme/better-editor/engine/schema";
import { blockPresentationExtensions } from "@acme/better-editor/ui/block-presentation";
import { createCodeBlockPresentation } from "@acme/better-editor/ui/code-block";
import { tablePresentationExtensions } from "@acme/better-editor/ui/table-presentation";
import { common } from "lowlight";

const highlighting = createSyntaxHighlighting(common);
const codePresentation = createCodeBlockPresentation({
  languages: highlighting.languages,
});

/** How Journl draws blocks, tables and code. The stories draw them like this too. */
export const blockViews = () => [
  ...tablePresentationExtensions(),
  highlighting.extension,
  ...blockPresentationExtensions(),
  ...documentExtensions()
    .filter((extension) => extension.name === "codeBlock")
    .map((extension) => extension.extend(codePresentation)),
];
