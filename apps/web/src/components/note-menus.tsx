"use client";

import { Button } from "@acme/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@acme/ui/dropdown-menu";
import {
  Compass,
  FileOutput,
  FolderInput,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import Link from "next/link";
import type { ReactNode, Ref } from "react";

type NoteMenuProps = {
  exploreHref: string;
  /** The "…" button. What the menu opens can stand at it. */
  ref?: Ref<HTMLButtonElement>;
};

function NoteMenu({
  children,
  exploreHref,
  label,
  ref,
}: NoteMenuProps & { children?: ReactNode; label: string }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        render={
          <Button
            ref={ref}
            aria-label={label}
            className="pointer-coarse:size-11 size-10 text-muted-foreground"
            size="icon"
            variant="ghost"
          >
            <MoreHorizontal />
          </Button>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem render={<Link href={exploreHref} />}>
            <Compass />
            Explore this note
          </DropdownMenuItem>
          {children}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** What someone can do with a page, beside its title. */
export function PageMenu({
  onDelete,
  onMove,
  ...props
}: NoteMenuProps & {
  onDelete: () => void;
  /** Absent until it is known where the page is. */
  onMove?: () => void;
}) {
  return (
    <NoteMenu label="Page actions" {...props}>
      <DropdownMenuItem disabled={!onMove} onClick={onMove}>
        <FolderInput />
        Move to…
      </DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem onClick={onDelete} variant="destructive">
        <Trash2 />
        Delete page
      </DropdownMenuItem>
    </NoteMenu>
  );
}

/** What someone can do with the entry of a day, beside its date. */
export function EntryMenu({
  moving = false,
  onConvert,
  onMove,
  ...props
}: NoteMenuProps & {
  /** It is on its way to another workspace. */
  moving?: boolean;
  onConvert: () => void;
  /** Absent when there is only one workspace. */
  onMove?: () => void;
}) {
  return (
    <NoteMenu label="Entry actions" {...props}>
      {onMove && (
        <DropdownMenuItem disabled={moving} onClick={onMove}>
          <FolderInput />
          Move to workspace…
        </DropdownMenuItem>
      )}
      <DropdownMenuItem disabled={moving} onClick={onConvert}>
        <FileOutput />
        Convert to page…
      </DropdownMenuItem>
    </NoteMenu>
  );
}
