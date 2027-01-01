import { Button } from "@acme/ui/button";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@acme/ui/collapsible";
import Link from "next/link";
import { getExploreTitle } from "~/references/explore-graph";
import type { RouterOutputs } from "~/trpc";

type Note = Pick<
  RouterOutputs["explore"]["listClusterMembers"]["items"][number],
  "evidence" | "href" | "kind" | "role" | "title"
>;

/** A note of a thread, and the passages that put it there. */
export function ThreadNote({
  note,
  noteHref,
  onOpenChange,
  open,
}: {
  note: Note;
  /** Where to explore the note. Its own `href` opens it. */
  noteHref: string;
  onOpenChange: (open: boolean) => void;
  /** Whether the passages show. */
  open: boolean;
}) {
  return (
    <Collapsible
      className="px-4 py-3"
      open={open}
      onOpenChange={onOpenChange}
      render={<article />}
    >
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <Link
          href={noteHref}
          className="min-w-36 flex-1 truncate py-2 text-sm hover:underline"
        >
          {getExploreTitle(note)}
        </Link>
        <div className="flex items-center gap-2">
          {!!note.evidence.length && (
            <CollapsibleTrigger
              render={<Button variant="ghost" size="sm" className="min-h-11" />}
            >
              Why here?
            </CollapsibleTrigger>
          )}
          <Link
            href={note.href}
            className="inline-flex min-h-11 items-center text-link text-xs"
          >
            Open note →
          </Link>
        </div>
      </div>
      <CollapsibleContent className="mt-2 space-y-3 rounded-lg bg-muted/30 p-3">
        <p className="text-muted-foreground text-xs">
          {note.role === "related"
            ? "References connect this note with several notes in the thread."
            : note.evidence.some(({ kind }) => kind === "document")
              ? "References written between notes support this grouping."
              : "Shared sources support this grouping."}
        </p>
        {note.evidence.map((evidence) => (
          <blockquote
            key={evidence.id}
            className="space-y-1 border-primary/30 border-l-2 pl-3"
          >
            <p className="break-words text-sm leading-relaxed">
              {evidence.excerpt || "This block contains the reference."}
            </p>
            <Link
              href={evidence.href}
              className="inline-flex min-h-11 items-center text-link text-xs"
            >
              Read passage →
            </Link>
          </blockquote>
        ))}
      </CollapsibleContent>
    </Collapsible>
  );
}
