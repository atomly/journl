// @vitest-environment jsdom
import type { Connect } from "@acme/events/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient } from "@trpc/client";
import { observable } from "@trpc/server/observable";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import { act, type ReactNode, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  afterEach,
  beforeEach,
  expect,
  onTestFinished,
  test,
  vi,
} from "vitest";
import { useSavedTitle } from "~/components/editor/use-saved-title";
import type { ApiRouter } from "~/trpc";
import { createQueryClient } from "~/trpc/query-client";
import { TRPCProvider } from "~/trpc/react";
import { entryBecamePage, pageRenamed } from "./definitions";
import { LiveEvents } from "./live-events";

/** What the server says on the open connection. */
type StreamMessage = Parameters<Parameters<Connect>[0]["message"]>[0];

const documentId = "0b0e0a52-6c1f-4c0f-9d5e-6f2b8f2f1f10";

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** The server keeps this one title. A later one has a later `updated_at`. */
const named = (title: string, updated_at: string) => ({ title, updated_at });

/** Says `Name: …` for a title that it heard, as a page or a day would. */
function Note({ readAt }: { readAt?: number }) {
  const [name, setName] = useState("");
  useSavedTitle(documentId, ({ title }) => setName(title), readAt);
  return <p>Name: {name}</p>;
}

/** A tab of the app, with a made-up server that has one document. */
async function openTab(title: ReturnType<typeof named> | null) {
  const asked: string[] = [];
  const server = { asked, send: (_: StreamMessage) => {}, title };
  const client = createTRPCClient<ApiRouter>({
    links: [
      () =>
        ({ op }) =>
          observable((observer) => {
            if (op.path === "events.follow") {
              server.send = (data) =>
                observer.next({ result: { data, type: "data" } });
              return;
            }
            server.asked.push(op.path);
            observer.next({ result: { data: server.title, type: "data" } });
            observer.complete();
          }),
    ],
  });
  const queryClient = createQueryClient();
  const { pages } = createTRPCOptionsProxy<ApiRouter>({ client, queryClient });
  const host = document.createElement("div");
  const root = createRoot(host);
  onTestFinished(async () => {
    await act(async () => root.unmount());
    queryClient.clear();
  });
  const settle = () => act(() => vi.advanceTimersByTimeAsync(10));
  const render = async (content?: ReactNode) => {
    act(() =>
      root.render(
        <QueryClientProvider client={queryClient}>
          <TRPCProvider
            keyPrefix=""
            queryClient={queryClient}
            trpcClient={client}
          >
            <LiveEvents>{content}</LiveEvents>
          </TRPCProvider>
        </QueryClientProvider>,
      ),
    );
    await settle();
  };
  await render();
  return {
    /** The server renders a page with the title that it has. */
    loadPage: () =>
      queryClient.setQueryData(
        pages.getTitle.queryKey({ documentId }),
        server.title,
      ),
    server,
    show: render,
    /** The server says something on the open connection. */
    async tell(message: StreamMessage) {
      act(() => server.send(message));
      await settle();
    },
    text: () => host.textContent,
    wait: (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms)),
  };
}

const happened = (name: string): StreamMessage => ({
  data: { documentId },
  id: name,
  name,
  type: "event",
});

test("a page does not ask for the name that came with it, and hears a new one", async () => {
  const tab = await openTab(named("Lisbon", "1"));
  tab.loadPage();
  await tab.show(<Note />);
  await tab.tell({ type: "ready" });
  expect(tab.text()).toBe("Name: Lisbon");
  expect(tab.server.asked).toEqual([]);

  tab.server.title = named("A week in Lisbon", "2");
  await tab.tell(happened(pageRenamed.name));
  expect(tab.text()).toBe("Name: A week in Lisbon");
  expect(tab.server.asked).toEqual(["pages.getTitle"]);
});

test("coming back to a page asks for nothing, unless it got a name meanwhile", async () => {
  const tab = await openTab(named("Porto", "1"));
  tab.loadPage();
  await tab.show(<Note />);
  await tab.tell({ type: "ready" });
  await tab.show();
  await tab.show(<Note />);
  expect(tab.text()).toBe("Name: Porto");
  expect(tab.server.asked).toEqual([]);

  await tab.show();
  tab.server.title = named("A week in Porto", "2");
  await tab.tell(happened(pageRenamed.name));
  await tab.show(<Note />);
  expect(tab.text()).toBe("Name: A week in Porto");
});

test("a page that was loaded a while ago asks for its name when it opens again", async () => {
  const tab = await openTab(named("Faro", "1"));
  tab.loadPage();
  await tab.show(<Note />);
  await tab.show();
  // This tab does not hear of the new name.
  tab.server.title = named("A week in Faro", "2");
  await tab.wait(31_000);
  await tab.show(<Note />);
  expect(tab.text()).toBe("Name: A week in Faro");
});

test("a page whose first connection takes long shows the name that it got meanwhile", async () => {
  const tab = await openTab(named("Braga", "1"));
  tab.loadPage();
  await tab.show(<Note />);
  tab.server.title = named("A week in Braga", "2");
  await tab.wait(31_000);
  expect(tab.text()).toBe("Name: Braga");
  await tab.tell({ type: "ready" });
  expect(tab.text()).toBe("Name: A week in Braga");
});

test("a day asks for no name, and hears it when it becomes a page", async () => {
  const tab = await openTab(null);
  await tab.show(<Note readAt={Date.now()} />);
  await tab.tell({ type: "ready" });
  expect(tab.server.asked).toEqual([]);

  tab.server.title = named("Page of the day", "1");
  await tab.tell(happened(entryBecamePage.name));
  expect(tab.text()).toBe("Name: Page of the day");
});

test("a day that becomes a page while it is out of sight shows that once it is reached", async () => {
  const tab = await openTab(null);
  const readAt = Date.now();
  await tab.show(<Note readAt={readAt} />);
  await tab.tell({ type: "ready" });
  await tab.show();
  tab.server.title = named("Page of the day", "1");
  await tab.tell(happened(entryBecamePage.name));
  await tab.show(<Note readAt={readAt} />);
  expect(tab.text()).toBe("Name: Page of the day");
});

test("a day that was never in sight also shows that it became a page", async () => {
  const tab = await openTab(null);
  const readAt = Date.now();
  await tab.tell({ type: "ready" });
  tab.server.title = named("Page of the day", "1");
  await tab.tell(happened(entryBecamePage.name));
  await tab.show(<Note readAt={readAt} />);
  expect(tab.text()).toBe("Name: Page of the day");
});
