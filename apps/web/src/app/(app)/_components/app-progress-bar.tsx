"use client";

import { Progress } from "@acme/ui/progress";
import { usePathname } from "next/navigation";
import React from "react";
import { withinWorkspace, workspaceIdFromPath } from "~/workspaces/paths";

const START_PROGRESS_INTERVAL_MS = 120;
const END_PROGRESS_TIMEOUT_MS = START_PROGRESS_INTERVAL_MS * 3;
const END_PROGRESS_MIN_TIMEOUT_MS = START_PROGRESS_INTERVAL_MS * 5;

type ApplicationProgressProps = Omit<
  React.ComponentProps<typeof Progress>,
  "value"
>;

export function AppProgressBar({ ...props }: ApplicationProgressProps) {
  const pathname = usePathname();

  const [progress, setProgress] = React.useState(0);

  const startTimeRef = React.useRef<number | null>(null);
  const progressIntervalRef = React.useRef<number | null>(null);
  const completionTimeoutRef = React.useRef<number | null>(null);

  const prevPathnameRef = React.useRef(pathname);

  const clearTimers = React.useEffectEvent(() => {
    if (progressIntervalRef.current) {
      window.clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    if (completionTimeoutRef.current) {
      window.clearTimeout(completionTimeoutRef.current);
      completionTimeoutRef.current = null;
    }
  });

  const isIdle = React.useEffectEvent(() => {
    return progress === 0 || progress >= 100;
  });

  const startProgress = React.useEffectEvent(() => {
    clearTimers();
    if (startTimeRef.current === null) {
      startTimeRef.current = performance.now();
    }
    progressIntervalRef.current = window.setInterval(() => {
      setProgress((prev) => {
        const ceiling = 92;
        const rate = prev < 50 ? 0.18 : 0.06;
        const next = prev + (ceiling - prev) * rate;
        return Math.min(next, ceiling);
      });
    }, START_PROGRESS_INTERVAL_MS);
  });

  const resetProgress = React.useEffectEvent(() => {
    clearTimers();
    startTimeRef.current = null;
    setProgress(0);
  });

  const endProgress = React.useEffectEvent(() => {
    const startedAt = startTimeRef.current ?? performance.now();
    const elapsed = performance.now() - startedAt;
    const remaining = Math.max(0, END_PROGRESS_MIN_TIMEOUT_MS - elapsed);

    completionTimeoutRef.current = window.setTimeout(() => {
      clearTimers();
      setProgress(99.99999);
      completionTimeoutRef.current = window.setTimeout(() => {
        setProgress(100);
        startTimeRef.current = null;
      }, END_PROGRESS_TIMEOUT_MS);
    }, remaining);
  });

  React.useEffect(() => {
    const prev = prevPathnameRef.current;
    if (pathname === prev) return;
    prevPathnameRef.current = pathname;

    if (!showsProgress(prev, pathname)) {
      resetProgress();
      return;
    }

    // If the bar isn't running, we still want a quick "pop" to indicate nav.
    if (isIdle()) resetProgress();
    startProgress();

    const timeoutId = window.setTimeout(() => {
      endProgress();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [pathname]);

  React.useEffect(() => clearTimers, []);

  const shouldShowProgress = progress > 0 && progress < 100;
  if (!shouldShowProgress) return null;

  return <Progress value={progress} {...props} />;
}

const content = /^\/(?:pages|folders|journal)\/[^/]+$/;
const journal = /^\/journal(?:\/|$)/;
const account = /^\/(?:account|subscription)(?:\/|$)/;

/**
 * Only opening a page, a folder, a journal entry or an account screen shows
 * progress. Another workspace, the main views and the days of an open journal
 * show at once.
 */
function showsProgress(from: string, to: string) {
  if (account.test(to)) return true;
  const fromWorkspace = workspaceIdFromPath(from);
  if (fromWorkspace && fromWorkspace !== workspaceIdFromPath(to)) return false;
  const path = withinWorkspace(to);
  if (journal.test(path) && journal.test(withinWorkspace(from))) return false;
  return content.test(path);
}
