"use client";

import { LoadError } from "~/components/editor/load-error";

export default function JournalDayError(props: {
  error: unknown;
  retry(): void;
}) {
  return <LoadError {...props} title="The journal couldn’t be loaded." />;
}
