"use client";
import { Button } from "@acme/ui/button";
import { Command, CommandInput } from "@acme/ui/command";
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
import { cn } from "@acme/ui/utils";
import { useQuery } from "@tanstack/react-query";
import { Layers, XIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { useDebounce } from "use-debounce";
import { useIsMobile } from "~/components/ui/use-shell-viewport";
import { useTRPC } from "~/trpc/react";
import { useWorkspaces } from "~/workspaces/use-workspaces";
import { WorkspaceIcon } from "~/workspaces/workspace-icon";
import { useWorkspaceId } from "~/workspaces/workspace-scope";
import { HeaderSearchTrigger } from "./header-search-trigger";
import { MIN_QUERY_LENGTH, SearchResults } from "./search-results";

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
  const router = useRouter();
  const { list } = useWorkspaces();
  const openId = useWorkspaceId();
  // Each search starts in the workspace on screen.
  const [selected, setSelected] = useState<string | null>(null);
  if (!isOpen && selected) setSelected(null);
  const searchIn = selected ?? openId;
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
      readFrom: searchIn === "all" ? "all" : [searchIn],
      threshold,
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
        className="flex max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] flex-col gap-0 overflow-hidden rounded-xl border bg-popover p-0 ring-0 sm:max-w-[560px]"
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
          <DialogHeader className="shrink-0 flex-row items-center justify-between gap-3 border-b px-4 py-3 text-left sm:px-6 sm:py-4">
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
                value={searchIn}
                onValueChange={setSelected}
              >
                <SelectTrigger
                  size="sm"
                  aria-label="Search in"
                  className="pointer-coarse:h-11 min-w-0 max-w-44 max-sm:mr-auto sm:ml-auto"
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
          <SearchResults
            error={isError}
            loading={isLoading}
            onOpen={(href) => {
              setIsOpen(false);
              router.push(href);
            }}
            onRetry={() => void refetch()}
            query={query}
            results={searchResults}
            workspaces={searchIn === "all" ? list : undefined}
          />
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
