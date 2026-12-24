"use client";
import { Alert, AlertDescription, AlertTitle } from "@acme/ui/alert";
import { Button } from "@acme/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@acme/ui/command";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@acme/ui/dialog";
import { Field, FieldGroup } from "@acme/ui/field";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { Skeleton } from "@acme/ui/skeleton";
import { Surface } from "@acme/ui/surface";

import { cn } from "@acme/ui/utils";
import { useQuery } from "@tanstack/react-query";

import { Layers, XIcon } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { useDebounce } from "use-debounce";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { useTRPC } from "~/trpc/react";
import Link from "~/workspaces/link";
import { useWorkspaceRouter, workspacePath } from "~/workspaces/navigation";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";
import { HeaderSearchTrigger } from "./header-search-trigger";

const MIN_QUERY_LENGTH = 2;
const DEFAULT_THRESHOLD = 0.25;
const DEFAULT_LIMIT = 10;
const DEFAULT_DEBOUNCE_TIME = 150;

type HeaderSearchButtonProps = Omit<
  React.ComponentProps<typeof Dialog>,
  "children"
> & {
  trigger?: React.ReactElement;
  /** Phones search from the header, larger screens from the sidebar. */
  placement: "header" | "sidebar";
  limit?: number;
  threshold?: number;
  debounceTime?: number;
};

export function HeaderSearchButton({
  trigger,
  placement,
  limit = DEFAULT_LIMIT,
  threshold = DEFAULT_THRESHOLD,
  debounceTime = DEFAULT_DEBOUNCE_TIME,
  ...rest
}: HeaderSearchButtonProps) {
  // Both exist at once, so only the visible one may answer ⌘K.
  const keyboardShortcut = useIsMobile() === (placement === "header");
  const dialogId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [keyboardNavigation, setKeyboardNavigation] = useState(false);
  const router = useWorkspaceRouter();
  const { list, active } = useWorkspaces();
  const [selected, setSelected] = useState("");
  // Each search starts in the workspace on screen.
  if (!isOpen && selected) setSelected("");
  const workspaceId = selected || active?.id;
  const [debouncedQuery] = useDebounce(query, debounceTime);

  // Keyboard shortcut handlers
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (
        keyboardShortcut &&
        (event.metaKey || event.ctrlKey) &&
        event.key === "k"
      ) {
        event.preventDefault();
        setIsOpen((prev) => !prev);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [keyboardShortcut]);

  const trpc = useTRPC();
  const {
    data: searchResults,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    ...trpc.notes.getSimilarNotes.queryOptions({
      limit,
      query: debouncedQuery,
      threshold,
      workspaceId,
    }),
    enabled: debouncedQuery.length > MIN_QUERY_LENGTH,
  });

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen} {...rest}>
      <DialogTrigger
        render={
          trigger ?? <HeaderSearchTrigger className="min-[701px]:hidden" />
        }
        aria-controls={dialogId}
      />
      <DialogContent
        id={dialogId}
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-[20px] border bg-popover p-0 ring-0 sm:max-w-[560px]"
        initialFocus={inputRef}
        data-shell-search
        showCloseButton={false}
      >
        <Command
          label="Search notes"
          className="h-auto min-h-0 rounded-none! bg-transparent p-0"
          shouldFilter={false}
          data-keyboard-navigation={keyboardNavigation}
          onKeyDownCapture={(event) => {
            if (event.key === "ArrowDown" || event.key === "ArrowUp")
              setKeyboardNavigation(true);
          }}
        >
          <Surface
            material="glass"
            className="shrink-0 rounded-none border-x-0 border-t-0"
          >
            <DialogHeader className="flex-row items-center justify-between gap-3 px-4 py-3 text-left sm:px-6 sm:py-4">
              <DialogTitle
                className={cn(
                  "text-xl leading-tight sm:text-2xl",
                  // A phone has room for the title or the workspace, not both.
                  list.length > 1 && "max-sm:sr-only",
                )}
              >
                Search your notebook
              </DialogTitle>
              {list.length > 1 && (
                <Select
                  items={{
                    all: "All workspaces",
                    ...Object.fromEntries(
                      list.map((item) => [item.id, item.name]),
                    ),
                  }}
                  value={workspaceId}
                  onValueChange={(value) => setSelected(value ?? "")}
                >
                  <SelectTrigger
                    aria-label="Search in"
                    className="pointer-coarse:h-11! min-w-0 max-w-44 max-sm:mr-auto sm:ml-auto"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent align="end" alignItemWithTrigger={false}>
                    <SelectGroup>
                      <SelectItem value="all">
                        <Layers aria-hidden />
                        All workspaces
                      </SelectItem>
                      {list.map((item) => (
                        <SelectItem key={item.id} value={item.id}>
                          <WorkspaceIcon icon={item.icon} />
                          <span className="truncate">{item.name}</span>
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
              <DialogClose
                aria-label="Close search"
                render={
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-11 shrink-0 focus-visible:ring-offset-0"
                  />
                }
              >
                <XIcon />
              </DialogClose>
            </DialogHeader>
          </Surface>
          <FieldGroup className="shrink-0 px-4 py-4 sm:px-6 sm:py-6">
            <Field>
              <CommandInput
                value={query}
                ref={inputRef}
                appearance="field"
                placeholder="Search pages and journal entries"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                onValueChange={(value) => {
                  setQuery(value);
                  setKeyboardNavigation(false);
                }}
              />
            </Field>
          </FieldGroup>
          {searchResults?.aiUsageLimitReached && !isError && (
            <div className="shrink-0 px-4 pt-4 sm:px-6">
              <Alert role="status" className="gap-1 p-3">
                <AlertTitle>AI usage limit reached</AlertTitle>
                <AlertDescription>
                  Text search is still available.
                </AlertDescription>
              </Alert>
            </div>
          )}
          {query.length > 0 && query.length <= MIN_QUERY_LENGTH && (
            <p
              role="status"
              className="px-4 pb-4 text-muted-foreground text-sm sm:px-6"
            >
              Enter at least {MIN_QUERY_LENGTH + 1} characters.
            </p>
          )}
          {query.length > MIN_QUERY_LENGTH && (
            <CommandList className="max-h-80 min-h-0 overscroll-contain px-4 py-4 sm:px-6">
              <CommandEmpty className="grid min-h-16 place-items-center p-0 sm:min-h-20">
                {isLoading ? (
                  <div className="flex w-full flex-col gap-5 py-2 sm:gap-6">
                    <Skeleton className="h-6 w-full rounded-md sm:h-7" />
                    <Skeleton className="h-6 w-[88%] rounded-md sm:h-7" />
                    <Skeleton className="h-6 w-[64%] rounded-md sm:h-7" />
                  </div>
                ) : isError ? (
                  <Alert
                    variant="destructive"
                    className="flex w-full flex-wrap items-center justify-between gap-3 p-4 text-left"
                  >
                    <AlertTitle className="min-w-0 whitespace-normal">
                      Couldn’t load search results.
                    </AlertTitle>
                    <Button variant="secondary" onClick={() => void refetch()}>
                      Try again
                    </Button>
                  </Alert>
                ) : !searchResults ? null : (
                  <span className="text-muted-foreground">
                    No results found.
                  </span>
                )}
              </CommandEmpty>
              <CommandGroup className="p-0">
                {searchResults?.notes.map((note) => {
                  const home =
                    workspaceId === "all" &&
                    list.find((item) => item.id === note.workspaceId);
                  const href = workspacePath(
                    note.type === "journal"
                      ? `/journal/${note.date}`
                      : `/pages/${note.id}`,
                    note.workspaceId,
                  );
                  return (
                    <Link key={note.id} href={href}>
                      <CommandItem
                        className="grid cursor-pointer grid-cols-1 gap-0 in-data-[slot=dialog-content]:rounded-none!"
                        onSelect={() => {
                          setIsOpen(false);
                          router.push(href);
                        }}
                      >
                        <div className="grid min-w-0 gap-1">
                          <div className="font-normal text-base leading-6">
                            {note.type === "page" ? (
                              <HighlightedText query={query}>
                                {note.header}
                              </HighlightedText>
                            ) : (
                              new Date(note.date).toLocaleDateString()
                            )}
                            {" · "}
                            {note.type === "journal" ? "Journal" : "Page"}
                            {home && (
                              <span className="text-muted-foreground">
                                {" · "}
                                <WorkspaceIcon
                                  icon={home.icon}
                                  className="mr-1 inline size-3.5 align-[-2px]"
                                />
                                {home.name}
                              </span>
                            )}
                          </div>
                          <div className="flex min-w-0 items-start justify-between gap-3 text-muted-foreground">
                            <div className="line-clamp-2 min-w-0 flex-1 text-[13px] leading-[1.6]">
                              <HighlightedText query={query} maxLength={120}>
                                {note.content}
                              </HighlightedText>
                            </div>
                            {note.type === "page" && (
                              <time
                                dateTime={note.updated_at}
                                className="shrink-0 whitespace-nowrap text-[11px] leading-[1.9]"
                              >
                                Last updated{" "}
                                {new Date(note.updated_at).toLocaleDateString()}
                              </time>
                            )}
                          </div>
                        </div>
                      </CommandItem>
                    </Link>
                  );
                })}
              </CommandGroup>
            </CommandList>
          )}
        </Command>
        <DialogFooter className="m-0 flex shrink-0 flex-row items-center justify-end rounded-none px-4 py-3 sm:justify-between sm:px-6">
          <span className="hidden text-muted-foreground text-xs sm:inline">
            ↑ ↓ navigate · Enter opens your note
          </span>
          <DialogClose render={<Button variant="secondary" />}>
            Close
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type HighlightedTextProps = {
  children: string;
  query: string;
  maxLength?: number;
};

function HighlightedText({ children, query, maxLength }: HighlightedTextProps) {
  // Truncate text if maxLength is provided
  const displayText =
    maxLength && children.length > maxLength
      ? `${children.slice(0, maxLength)}...`
      : children;

  if (!query || query.length < MIN_QUERY_LENGTH) {
    return <>{displayText}</>;
  }

  const queryWords = query
    .toLowerCase()
    .split(/\s+/)
    .filter((word) => word.length > 0);

  if (queryWords.length === 0) {
    return <>{children}</>;
  }

  const regex = new RegExp(
    `(${queryWords
      .map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("|")})`,
    "gi",
  );

  const parts = displayText.split(regex);

  return (
    <>
      {parts.map((part, index) => {
        const isMatch = queryWords.some(
          (word) => part.toLowerCase() === word.toLowerCase(),
        );
        return isMatch ? (
          <mark
            // biome-ignore lint/suspicious/noArrayIndexKey: <Using the `index` is fine here.>
            key={`${part}-${index}`}
            className="bg-transparent font-normal text-inherit"
          >
            {part}
          </mark>
        ) : (
          part
        );
      })}
    </>
  );
}
