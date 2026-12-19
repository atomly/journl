import { isRecord } from "~/lib/is-record";

export const APP_PREFERENCES_COOKIE_NAME = "journl:preferences";
export const APP_PREFERENCES_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export const APP_SIDEBAR_WIDTH_REM_DEFAULT = 13.5;
export const APP_SIDEBAR_WIDTH_REM_MIN = 12.5;
export const APP_SIDEBAR_WIDTH_REM_MAX = 20;

export const CHAT_SIDEBAR_WIDTH_REM_DEFAULT = 25;
export const CHAT_SIDEBAR_WIDTH_REM_MIN = 22.5;
export const CHAT_SIDEBAR_WIDTH_REM_MAX = 32.5;
// Existing expanded assistant mode remains available independently of normal resize bounds.
export const CHAT_SIDEBAR_EXPANDED_WIDTH_REM = 44;

export type JournalTimelineView = "timeline" | "entries";

export type AppPreferences = {
  journalTimelineView: JournalTimelineView;
  appSidebarOpen: boolean;
  appSidebarWidthRem: number;
  chatSidebarOpen: boolean;
  chatSidebarWidthRem: number;
};

export const DEFAULT_APP_PREFERENCES: AppPreferences = {
  appSidebarOpen: true,
  appSidebarWidthRem: APP_SIDEBAR_WIDTH_REM_DEFAULT,
  chatSidebarOpen: true,
  chatSidebarWidthRem: CHAT_SIDEBAR_WIDTH_REM_DEFAULT,
  journalTimelineView: "entries",
};

function normalizeSidebarWidth(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
) {
  const resolved =
    typeof value === "number"
      ? value
      : typeof value === "string"
        ? Number.parseFloat(value)
        : Number.NaN;

  if (!Number.isFinite(resolved)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, resolved));
}

/** Replace each missing or invalid preference with its default. */
export function normalizeAppPreferences(
  input?: { [Name in keyof AppPreferences]?: unknown } | null,
): AppPreferences {
  const journalTimelineView = input?.journalTimelineView;
  const appSidebarOpen = input?.appSidebarOpen;
  const chatSidebarOpen = input?.chatSidebarOpen;

  return {
    appSidebarOpen:
      typeof appSidebarOpen === "boolean"
        ? appSidebarOpen
        : DEFAULT_APP_PREFERENCES.appSidebarOpen,
    appSidebarWidthRem: normalizeSidebarWidth(
      input?.appSidebarWidthRem,
      APP_SIDEBAR_WIDTH_REM_MIN,
      APP_SIDEBAR_WIDTH_REM_MAX,
      DEFAULT_APP_PREFERENCES.appSidebarWidthRem,
    ),
    chatSidebarOpen:
      typeof chatSidebarOpen === "boolean"
        ? chatSidebarOpen
        : DEFAULT_APP_PREFERENCES.chatSidebarOpen,
    chatSidebarWidthRem: normalizeSidebarWidth(
      input?.chatSidebarWidthRem,
      CHAT_SIDEBAR_WIDTH_REM_MIN,
      CHAT_SIDEBAR_EXPANDED_WIDTH_REM,
      DEFAULT_APP_PREFERENCES.chatSidebarWidthRem,
    ),
    journalTimelineView:
      journalTimelineView === "timeline" || journalTimelineView === "entries"
        ? journalTimelineView
        : DEFAULT_APP_PREFERENCES.journalTimelineView,
  };
}

export function parseAppPreferences(value?: string | null): AppPreferences {
  if (!value) {
    return DEFAULT_APP_PREFERENCES;
  }

  try {
    const decoded = decodeURIComponent(value);
    const parsed: unknown = JSON.parse(decoded);
    return normalizeAppPreferences(isRecord(parsed) ? parsed : null);
  } catch {
    return DEFAULT_APP_PREFERENCES;
  }
}

export function serializeAppPreferences(preferences: AppPreferences) {
  return JSON.stringify(preferences);
}
