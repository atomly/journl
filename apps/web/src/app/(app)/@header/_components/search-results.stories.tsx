import { Command, CommandInput } from "@acme/ui/command";
import { useState } from "react";
import { expect, fn } from "storybook/test";
import preview from "../../../../../.storybook/preview";
import { SearchResults } from "./search-results";

type Results = NonNullable<
  React.ComponentProps<typeof SearchResults>["results"]
>;

const basil = {
  content: "Water the basil every second day, and keep it out of the wind.",
  created_at: "2026-12-14T10:00:00Z",
  header: "Basil on the balcony",
  id: "basil",
  similarity: 1,
  type: "page",
  updated_at: "2026-12-14T10:00:00Z",
  workspaceId: "garden",
} satisfies Results["notes"][number];
const day = {
  content: "Bought basil at the market.",
  created_at: "2026-12-06T10:00:00Z",
  date: "2026-12-06",
  id: "day",
  similarity: 0.8,
  type: "journal",
  updated_at: "2026-12-06T10:00:00Z",
  workspaceId: "personal",
} satisfies Results["notes"][number];

const found = { aiUsageLimitReached: false, notes: [basil, day] };

const meta = preview.meta({
  args: { onOpen: fn(), onRetry: fn(), query: "basil", results: found },
  component: SearchResults,
  render: function Render(args) {
    const [query, setQuery] = useState(args.query);
    return (
      <Command
        className="h-auto w-full max-w-[560px] rounded-xl border bg-popover p-0"
        // The search dialog styles its results with this.
        data-shell-search
        label="Search notes"
        shouldFilter={false}
      >
        <div className="p-6">
          <CommandInput
            appearance="field"
            onValueChange={setQuery}
            value={query}
          />
        </div>
        <SearchResults {...args} query={query} />
      </Command>
    );
  },
});

/** The arrow keys go through the results, and Enter opens one. */
export const Found = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    await userEvent.keyboard("{ArrowDown}");
    await expect(
      canvas.getByRole("option", { name: /^12\/6\/2026 · Journal/ }),
    ).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    await expect(args.onOpen).toHaveBeenCalledWith(
      "/w/personal/journal/2026-12-06",
    );
  },
});

/** A search in all workspaces says where each result is. */
export const InAllWorkspaces = meta.story({
  args: {
    workspaces: [
      { icon: "House", id: "personal", name: "Personal" },
      { icon: "🌿", id: "garden", name: "Garden club" },
    ],
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("option", { name: /Basil on the balcony/ }),
    ).toHaveTextContent("Garden club");
  },
});

/** Without the AI, a search still finds the words of a note. */
export const AiLimitReached = meta.story({
  args: { results: { ...found, aiUsageLimitReached: true } },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "AI usage limit reached",
    );
    await expect(
      canvas.queryByRole("button", { name: "Try again" }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole("option", { name: /Basil on the balcony/ }),
    );
    await expect(args.onOpen).toHaveBeenCalledWith("/w/garden/pages/basil");
  },
});

export const TooShort = meta.story({
  args: { query: "ba", results: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "Enter at least 3 characters.",
    );
  },
});

export const Loading = meta.story({
  args: { loading: true, results: undefined },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("status", { name: "Searching" }),
    ).toBeVisible();
  },
});

export const Nothing = meta.story({
  args: { results: { aiUsageLimitReached: false, notes: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("status")).toHaveTextContent(
      "No results found.",
    );
  },
});

export const Failed = meta.story({
  args: { error: true, results: undefined },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
});
