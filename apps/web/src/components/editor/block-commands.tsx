import {
  defaultSlashItems,
  type SlashMenuItem,
} from "@acme/better-editor/engine/slash-items";
import {
  AtSign,
  ChevronRight,
  Code,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Heading5,
  Heading6,
  List,
  ListOrdered,
  ListTodo,
  ListTree,
  type LucideIcon,
  MessageSquareText,
  Minus,
  Quote,
  Square,
  Table,
  Type,
} from "lucide-react";

/** By the title of the command, which "Turn into" shows too. */
const icons: Record<string, LucideIcon> = {
  "Bullet list": List,
  Callout: MessageSquareText,
  Checklist: ListTodo,
  Code,
  Divider: Minus,
  "Heading 1": Heading1,
  "Heading 2": Heading2,
  "Heading 3": Heading3,
  "Heading 4": Heading4,
  "Heading 5": Heading5,
  "Heading 6": Heading6,
  "Link to a note": AtSign,
  "Numbered list": ListOrdered,
  Quote,
  Table,
  "Table of contents": ListTree,
  Text: Type,
};

export function BlockCommand({ title }: { title: string }) {
  const Icon =
    icons[title] ?? (title.startsWith("Toggle") ? ChevronRight : Square);
  return (
    <>
      <Icon className="text-muted-foreground" />
      <span className="min-w-0 truncate">{title}</span>
    </>
  );
}

/** Opens the same list as typing `@`. The editor needs `createNoteLinks`. */
const linkToNote: SlashMenuItem = {
  group: "Links",
  id: "link-to-note",
  keywords: "mention page reference",
  run: ({ transaction }) => transaction.insertText("@"),
  shortcut: "@",
  title: "Link to a note",
};

/** What the `/` menu offers in a note. */
export const noteCommands: readonly SlashMenuItem[] = (() => {
  const items = [...defaultSlashItems()];
  const structure = items.findIndex((item) => item.group === "Structure");
  items.splice(structure, 0, linkToNote);
  return items;
})();
