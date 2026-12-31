"use client";

import { Checkbox } from "@acme/ui/checkbox";
import { Field, FieldLabel } from "@acme/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@acme/ui/select";
import { useId } from "react";

export type RecentFilter = {
  sort: "latest" | "oldest";
  /** Leaves out the notes that link to another one. */
  unlinkedOnly: boolean;
};
const RECENT_SORTS: { label: string; value: RecentFilter["sort"] }[] = [
  { label: "Newest first", value: "latest" },
  { label: "Oldest first", value: "oldest" },
];

/** The heading above the recent notes, and which of them it shows. */
export function RecentNotesFilter({
  onChange,
  sort,
  unlinkedOnly,
}: RecentFilter & { onChange: (filter: Partial<RecentFilter>) => void }) {
  const unlinkedId = useId();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="font-medium">
          {unlinkedOnly ? "Unlinked notes" : "Recent notes"}
        </h2>
        <p className="mt-1 text-muted-foreground text-sm">
          Choose a note to follow its connections.
        </p>
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <Field orientation="horizontal" className="min-h-11 w-auto">
          <Checkbox
            id={unlinkedId}
            checked={unlinkedOnly}
            onCheckedChange={(unlinkedOnly) => onChange({ unlinkedOnly })}
          />
          <FieldLabel htmlFor={unlinkedId} className="font-normal">
            Unlinked only
          </FieldLabel>
        </Field>
        <Select
          items={RECENT_SORTS}
          value={sort}
          onValueChange={(sort) => onChange({ sort: sort ?? "latest" })}
        >
          <SelectTrigger
            size="sm"
            aria-label="Sort recent notes"
            className="h-11 rounded-lg"
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end" alignItemWithTrigger={false}>
            {RECENT_SORTS.map(({ label, value }) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
