import { Journal } from "~/app/(app)/journal/_components/journal-list";

/** The journal stays mounted while someone moves between its days. */
export default function JournalLayout({
  children,
}: LayoutProps<"/w/[workspaceId]/journal">) {
  return (
    <main className="h-full w-full">
      {/* First, so the entries a page loads are there when the list starts. */}
      {children}
      <Journal />
    </main>
  );
}
