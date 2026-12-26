"use client";

import { LoadError } from "~/components/editor/load-error";

export default function PageError(props: { error: unknown; retry(): void }) {
  return <LoadError {...props} title="This page couldn’t be loaded." />;
}
