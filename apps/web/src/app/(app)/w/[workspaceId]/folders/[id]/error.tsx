"use client";

import { LoadError } from "~/components/editor/load-error";

export default function FolderError(props: { error: unknown; retry(): void }) {
  return <LoadError {...props} title="This folder couldn’t be loaded." />;
}
