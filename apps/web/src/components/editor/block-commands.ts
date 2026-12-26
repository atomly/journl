import {
  defaultSlashItems,
  type SlashMenuItem,
} from "@acme/better-editor/engine/slash-items";
import { journlDocument } from "@acme/document/definition";
import { AtSign } from "lucide-react";

/** Opens the same list as typing `@`. The editor needs `createNoteLinks`. */
const linkToNote: SlashMenuItem = {
  group: "Links",
  icon: AtSign,
  id: "link-to-note",
  keywords: "mention page reference",
  run: ({ transaction }) => transaction.insertText("@"),
  shortcut: "@",
  title: "Link to a note",
};

/** What the `/` menu offers in a note. */
export const noteCommands: readonly SlashMenuItem[] = (() => {
  const items = [...defaultSlashItems(journlDocument)];
  const structure = items.findIndex((item) => item.group === "Structure");
  items.splice(structure, 0, linkToNote);
  return items;
})();
