"use client";

import {
  AlertCircleIcon,
  CloudCheckIcon,
  CloudOffIcon,
  LoaderCircleIcon,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { failedWrite, useWriteStatuses } from "./editor-writes";

export function SaveStatus() {
  const writes = useWriteStatuses();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  const failed = failedWrite(writes);
  const saving = writes.some((entry) => entry.busy);
  const status = !online
    ? "Offline"
    : failed
      ? failed.status === "failed"
        ? "Couldn’t save"
        : "Collaboration paused"
      : saving
        ? "Saving…"
        : writes.some((entry) => entry.status !== "connecting")
          ? "Saved"
          : "Autosave on";
  const Icon = !online
    ? CloudOffIcon
    : failed
      ? AlertCircleIcon
      : saving
        ? LoaderCircleIcon
        : CloudCheckIcon;
  const icon = (
    <Icon
      aria-hidden="true"
      className={
        failed
          ? "size-4 text-destructive"
          : online && saving
            ? "size-4 animate-spin motion-reduce:animate-none"
            : "size-4 text-muted-foreground"
      }
    />
  );
  return (
    <div
      data-save-status
      className="inline-flex size-8 items-center justify-center"
      title={status}
    >
      <span role="status" aria-atomic="true" className="sr-only">
        {status}
      </span>
      {failed && online ? (
        <Link
          href={failed.href}
          aria-label="Open document"
          className="inline-flex size-8 items-center justify-center"
        >
          {icon}
        </Link>
      ) : (
        icon
      )}
    </div>
  );
}
