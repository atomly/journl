import {
  type BrowserContextOptions,
  test as base,
  expect,
  type Locator,
  type Page,
} from "@playwright/test";
import { journalTitle } from "~/lib/journal-date";
import { browserFixture, fixtureId } from "./data";
import { expectSelected, lines, selectLines } from "./writing";

/**
 * The addresses of the document API. Only this file knows them: tests hold,
 * refuse or watch requests by the names in `requests`.
 */
export const documentApi = {
  changes: "/api/collaboration/events",
  read: "/api/trpc/document.read",
  remove: "/api/trpc/document.delete",
  rename: "/api/trpc/pages.updateTitle",
  save: "/api/trpc/document.commit",
};

/** Requests by what they are for. Give these to `page.route`. */
export const requests = {
  /** The live connection that brings what others write. */
  changes: /\/api\/collaboration\/events\?/,
  /** What is written in embedded notes. */
  embeds: /\/api\/trpc\/[^?]*references\.getEmbedContent/,
  /** All that a tab hears from others: their writing, new names and moves. */
  hearing: /\/api\/(collaboration\/events\?|trpc\/[^?]*events\.follow)/,
  /** Which note or website a pasted address is. */
  lookups: /\/api\/trpc\/[^?]*references\.resolveUrls/,
  /** Titles and descriptions of notes and websites. */
  previews: /\/api\/trpc\/[^?]*references\.getPreviews/,
  reads: /\/api\/trpc\/[^?]*document\.read/,
  renames: /\/api\/trpc\/[^?]*pages\.updateTitle/,
  saves: /\/api\/trpc\/[^?]*document\.commit/,
};

let warmedWorkflowRoute: Promise<void> | undefined;
/**
 * The local workflow queue delivers by fetching the app's own workflow
 * route, which a cold dev server compiles on demand. On slow runners the
 * first delivery outlives its attempt and stalls the first
 * workflow-starting mutation (the runner sees an in-flight create that
 * never settles). Compile the route once per worker before the first
 * test; any response counts, and a warm failure must not fail tests.
 */
function warmWorkflowDeliveryRoute(page: Page) {
  warmedWorkflowRoute ??= page.request
    .get("/.well-known/workflow/v1/flow")
    .then(
      () => undefined,
      () => undefined,
    );
  return warmedWorkflowRoute;
}

let warmedSoftRoutes: Promise<void> | undefined;
/**
 * Soft navigations race the dev server's on-demand route compilation: on
 * a cold, slow runner the first router.push to an uncompiled route can
 * outlive an assertion's timeout. Compile the routes tests navigate to
 * once per worker, after the session is established; any response counts
 * and a warm failure must not fail tests.
 */
function warmSoftNavigationRoutes(page: Page) {
  const home = `/w/${browserFixture.workspaces.owner}`;
  warmedSoftRoutes ??= Promise.all([
    page.request.get(`${home}/pages/${fixtureId(25)}`),
    page.request.get("/account/settings"),
    page.request.get(`${home}/journal`),
    page.request.get(`${home}/explore`),
  ]).then(
    () => undefined,
    () => undefined,
  );
  return warmedSoftRoutes;
}

type SessionState = Exclude<
  BrowserContextOptions["storageState"],
  string | undefined
>;

/** Signed-in sessions shared by the tests of one worker. */
type Sessions = {
  /** The saved session for an account. Signs it in on first use. */
  get(email: string): Promise<SessionState>;
  /** Sign the account in again next time if a test signed this session out. */
  check(email: string, session: SessionState): Promise<void>;
};

/**
 * Tests share one signed-in session per account, as Playwright recommends:
 * each worker signs an account in once, and every test that uses it starts
 * from the saved cookies. A test that signs out ends that session for
 * everyone, so each test checks it afterwards and a signed-out session is
 * replaced before the next test.
 */
export const test = base.extend<
  {
    workspaceReview: boolean;
    otherOwner: boolean;
    journalPagination: boolean;
    journalScroll: boolean;
  },
  { sessions: Sessions }
>({
  journalPagination: [false, { option: true }],
  journalScroll: [false, { option: true }],
  otherOwner: [false, { option: true }],
  page: async ({ page }, use) => {
    await warmWorkflowDeliveryRoute(page);
    await warmSoftNavigationRoutes(page);
    await use(page);
  },
  sessions: [
    async ({ playwright }, use, workerInfo) => {
      // The origin must match the running server's trusted origins. Derive it
      // from the configured base URL so worktree runners on other ports work.
      const baseURL = workerInfo.project.use.baseURL ?? "http://127.0.0.1:3100";
      const { origin } = new URL(baseURL);
      const signedIn = new Map<string, Promise<SessionState>>();
      async function signIn(email: string) {
        const request = await playwright.request.newContext({ baseURL });
        try {
          const response = await request.post("/api/auth/sign-in/email", {
            data: { email, password: browserFixture.password },
            headers: { Origin: origin },
          });
          expect(response.ok(), await response.text()).toBe(true);
          return await request.storageState();
        } finally {
          await request.dispose();
        }
      }
      await use({
        async check(email, session) {
          const request = await playwright.request.newContext({
            baseURL,
            storageState: session,
          });
          try {
            const response = await request.get("/api/auth/get-session");
            if (!response.ok() || (await response.json()) === null)
              signedIn.delete(email);
          } finally {
            await request.dispose();
          }
        },
        get(email) {
          let session = signedIn.get(email);
          if (!session) {
            session = signIn(email);
            signedIn.set(email, session);
          }
          return session;
        },
      });
    },
    { scope: "worker" },
  ],
  storageState: async (
    { sessions, otherOwner, journalPagination, journalScroll, workspaceReview },
    use,
  ) => {
    const email = workspaceReview
      ? browserFixture.workspaceEmail
      : journalPagination
        ? browserFixture.paginationEmail
        : journalScroll
          ? browserFixture.scrollEmail
          : otherOwner
            ? browserFixture.otherEmail
            : browserFixture.email;
    const session = await sessions.get(email);
    await use(session);
    await sessions.check(email, session);
  },
  workspaceReview: [false, { option: true }],
});
export { expect };

/** Answer every save the way the server does for edits it can never store. */
export async function refuseSaves(page: Page) {
  await page.route(requests.saves, (route) => {
    const { pathname } = new URL(route.request().url());
    const paths = pathname.slice("/api/trpc/".length).split(",");
    return route.fulfill({
      json: paths.map((path) => ({
        error: {
          json: {
            code: -32600,
            data: { code: "BAD_REQUEST", httpStatus: 400, path },
            message: "The document could not be read or saved: refused.",
          },
        },
      })),
      status: 400,
    });
  });
}

/**
 * Refuse saves as {@link refuseSaves} does, but only once the test says so.
 * Until then they wait, so that the writer can be in the middle of something.
 */
export async function refuseSavesLater(page: Page) {
  let refuse = () => {};
  const held = new Promise<void>((resolve) => {
    refuse = resolve;
  });
  await refuseSaves(page);
  await page.route(requests.saves, async (route) => {
    await held;
    await route.fallback();
  });
  return () => refuse();
}

/** The seeded "Browser folder" in the page tree, expanded or not. */
export function browserFolder(page: Page) {
  return page.getByRole("button", {
    name: /^(Expand|Collapse) Browser folder$/,
  });
}

/**
 * Scroll the open page tree until `item` has loaded, as a person would. Other
 * tests add pages above the seeded ones, and the tree loads more of them
 * only as it scrolls.
 */
export async function scrollPagesTo(item: Locator) {
  const tree = item
    .page()
    .getByRole("region", { name: "Page tree" })
    .filter({ visible: true });
  await expect(async () => {
    if (await item.filter({ visible: true }).count()) return;
    await tree.locator("li").last().scrollIntoViewIfNeeded();
    await expect(item.filter({ visible: true }).first()).toBeVisible({
      timeout: 1000,
    });
  }).toPass();
}

/** The header toggle and the desktop navigation are mutually exclusive. */
export async function createPageFromSidebar(page: Page) {
  const toggle = page
    .locator("header")
    .getByRole("button", { exact: true, name: "Toggle Sidebar" });
  const create = page.getByRole("button", { exact: true, name: "New page" });
  await expect(toggle.or(create)).toBeEnabled();
  if (await toggle.isVisible()) await toggle.click();
  await create.click();
  await expect(page).toHaveURL(/\/pages\/[^/]+$/);
  await expect(
    page.getByRole("dialog", { name: "Notebook navigation" }),
  ).toBeHidden();
  await expect(
    page.getByRole("textbox", { exact: true, name: "Document editor" }),
  ).toBeEditable();
}

/** The editor of one day. The journal shows the days around it as well. */
/**
 * Everything written so far is saved. Use it in a journal with a damaged day,
 * where the header warns about that day and doesn't say "Saved".
 */
export const expectSaved = (page: Page) =>
  expect(page.locator('[data-save-status="saved"]')).toBeAttached();

export function journalEditor(page: Page, date: string) {
  return page
    .getByRole("region", { exact: true, name: journalTitle(date) })
    .getByRole("textbox", { exact: true, name: "Document editor" });
}

export async function focusNewPageEditor(editor: Locator) {
  const page = editor.page();
  // A fresh document has no pending page-created event to move focus.
  await page.reload({ waitUntil: "domcontentloaded" });
  await editor.click();
  await expect(editor).toBeFocused();
}

export async function applyEditorLink(page: Page, href: string) {
  const input = page.getByRole("textbox", {
    exact: true,
    name: "Reference URL",
  });
  await page.keyboard.press("ControlOrMeta+k");
  await expect(input).toBeFocused();
  await input.fill(href);
  await expect(input).toHaveValue(href);
  await page.getByRole("button", { exact: true, name: "Apply link" }).click();
  await expect(input).toBeHidden();
}

export async function insertTableOnNewPage(editor: Locator) {
  await focusNewPageEditor(editor);
  const page = editor.page();
  await editor.press("/");
  const commands = page.getByRole("listbox", { name: "Block commands" });
  await expect(commands).toBeVisible();
  await editor.pressSequentially("table");
  await expect(editor).toHaveText("/table");
  await commands.getByRole("option", { exact: true, name: "Table" }).click();
}

/** Use real key events and wait for each split before typing into its new paragraph. */
export async function typeParagraphs(editor: Locator, paragraphs: string[]) {
  await editor.fill("");
  for (const [index, text] of paragraphs.entries()) {
    if (index) await editor.press("Enter");
    await expect(lines(editor)).toHaveCount(index + 1);
    await editor.pressSequentially(text, { delay: 20 });
  }
}

/**
 * Select everything that is written.
 *
 * Playwright's iPhone runs on Linux, where Ctrl+A goes to the start of the
 * line. There, drag from the first line to the last one instead.
 */
export async function selectEditorText(editor: Locator) {
  const page = editor.page();
  const emulatedIOS = await editor.evaluate(() =>
    /iPhone|iPad|iPod/.test(navigator.userAgent),
  );
  if (emulatedIOS)
    return selectLines(lines(editor).first(), lines(editor).last());
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+a");
  const all = (await editor.innerText()).replace(/\s+/g, " ").trim();
  await expectSelected(page, all);
}

/**
 * Make a note read-only the way it happens to a writer: the server refuses an
 * edit, and Journl pauses editing until the writer decides what to do.
 *
 * Call `refuseSaves` first, and write something.
 *
 * @returns A function that drops the refused edits and edits again.
 */
export async function reviewRefusedEdits(page: Page) {
  const dialog = page.getByRole("alertdialog");
  await dialog.getByRole("button", { name: "Review my edits first" }).click();
  await expect(dialog).toBeHidden();
  return async () => {
    await page.unroute(requests.saves);
    await page
      .locator("header")
      .getByRole("button", { exact: true, name: "Editing paused" })
      .click();
    await dialog
      .getByRole("button", { name: "Discard unsaved edits and reopen" })
      .click();
    await expect(dialog).toBeHidden();
  };
}

/** Observe uncaught page JS across navigation. WebKit also emits native loader
 * diagnostics as pageerror (playwright#43120); those are not DOM exceptions.
 * Worker-only errors remain outside this page-specific assertion. */
export async function observePageErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  await page.exposeFunction("__journlReportPageError", (message: string) => {
    errors.push(message);
  });
  await page.addInitScript(() => {
    const report = (reason: unknown) => {
      let message: string;
      if (reason instanceof Error) message = reason.message;
      else if (typeof reason === "string") message = reason;
      else {
        try {
          message = JSON.stringify(reason) ?? String(reason);
        } catch {
          message = String(reason);
        }
      }
      const bridge = (
        window as unknown as {
          __journlReportPageError: (message: string) => Promise<void>;
        }
      ).__journlReportPageError;
      // Only the test bridge can disappear while its document is being torn down.
      void bridge(message).catch(() => {});
    };
    addEventListener("error", (event) => {
      if (event instanceof ErrorEvent) report(event.error ?? event.message);
    });
    addEventListener("unhandledrejection", (event) => report(event.reason));
  });
  return errors;
}
