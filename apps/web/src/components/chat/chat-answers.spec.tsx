// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createUIMessageStream,
  createUIMessageStreamResponse,
  type UIMessage,
} from "ai";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { JournlAgentProvider } from "~/hooks/use-journl-agent";
import { JournlChatProvider, useJournlChat } from "~/hooks/use-journl-chat";
import { ChatPanel } from "./chat-panel";
import { ChatPresentationProvider } from "./chat-presentation";

const fixture = vi.hoisted(() => ({
  /** What the assistant's server does with each request. */
  answer: vi.fn<(signal: AbortSignal) => Promise<Response>>(),
  branch: vi.fn(),
}));
vi.mock("~/env", () => ({ env: {} }));
vi.mock("next/navigation", () => ({ usePathname: () => "/journal" }));
vi.mock("~/workspaces/workspace-scope", () => ({
  useWorkspaceId: () => "personal",
}));
vi.mock("~/workspaces/use-workspaces", () => {
  const list = [{ icon: "House", id: "personal", name: "Personal" }];
  return { useWorkspaces: () => ({ list }) };
});
// None of these answers uses a tool.
const noTool = vi.hoisted(() => (name: string) => () => ({ name }));
vi.mock("~/ai/tools/create-page/client", () => ({
  useCreatePageTool: noTool("createPage"),
}));
vi.mock("~/ai/tools/navigate-journal-entry/client", () => ({
  useNavigateJournalEntryTool: noTool("navigateJournalEntry"),
}));
vi.mock("~/ai/tools/navigate-page/client", () => ({
  useNavigatePageTool: noTool("navigatePage"),
}));
vi.mock("~/ai/tools/write/client", () => ({ useWriteTool: noTool("write") }));
vi.mock("~/trpc/react", () => {
  const conversation = { hasMore: false, messages: [], title: "New chat" };
  const client = {
    chat: {
      branch: { mutate: fixture.branch },
      create: {
        mutate: async () => ({ ...conversation, threadId: "journl:ada" }),
      },
    },
  };
  return { useTRPCClient: () => client };
});

const answerWith = (text: string) =>
  createUIMessageStreamResponse({
    stream: createUIMessageStream({
      execute: ({ writer }) => {
        writer.write({ messageId: "answer", type: "start" });
        writer.write({ id: "text", type: "text-start" });
        writer.write({ delta: text, id: "text", type: "text-delta" });
        writer.write({ id: "text", type: "text-end" });
        writer.write({ finishReason: "stop", type: "finish" });
      },
    }),
  });

let container: HTMLDivElement;
let root: Root;
let chat: ReturnType<typeof useJournlChat>["chat"];

function ReadChat() {
  chat = useJournlChat().chat;
  return null;
}

const button = (name: string) =>
  [...container.querySelectorAll("button")].find(
    (item) => (item.getAttribute("aria-label") ?? item.textContent) === name,
  );

async function press(name: string) {
  const found = await vi.waitFor(() => {
    const item = button(name);
    if (!item || item.disabled) throw new Error(`No button "${name}"`);
    return item;
  });
  await act(async () => found.click());
}

function composer() {
  const input = container.querySelector("textarea");
  if (!input) throw new Error("No message field");
  return input;
}

async function write(text: string) {
  const input = composer();
  await act(async () => {
    // React ignores a value set through its own patched setter.
    Object.getOwnPropertyDescriptor(
      HTMLTextAreaElement.prototype,
      "value",
    )?.set?.call(input, text);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  // The browser test environment doesn't measure anything.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      disconnect() {}
      observe() {}
      unobserve() {}
    },
  );
  vi.stubGlobal("fetch", (_url: string, { signal }: { signal: AbortSignal }) =>
    fixture.answer(signal),
  );
  container = document.body.appendChild(document.createElement("div"));
  root = createRoot(container);
  await act(async () =>
    root.render(
      <QueryClientProvider client={new QueryClient()}>
        <JournlAgentProvider>
          <JournlChatProvider
            messages={[]}
            owner="ada"
            transport={{ api: "/api/ai/journl-agent" }}
          >
            <ReadChat />
            <ChatPresentationProvider>
              <ChatPanel welcome={null} />
            </ChatPresentationProvider>
          </JournlChatProvider>
        </JournlAgentProvider>
      </QueryClientProvider>,
    ),
  );
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("an answer that comes after Cancel doesn't show, and writing goes on", async () => {
  let signal: AbortSignal | undefined;
  let arrive = (_answer: Response) => {};
  fixture.answer.mockImplementation((request) => {
    signal = request;
    return new Promise((resolve) => {
      arrive = resolve;
    });
  });
  await write("Find a useful note");
  await press("Send message");
  await press("Cancel");
  expect(signal?.aborted).toBe(true);

  await act(async () => arrive(answerWith("Useful answer")));
  await write("Next request");
  expect(button("Send message")?.disabled).toBe(false);
  expect(composer().value).toBe("Next request");
  expect(container.textContent).not.toContain("Useful answer");
});

test("a failed answer can be asked for again, without sending the message twice", async () => {
  fixture.answer.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  fixture.answer.mockImplementationOnce(async () =>
    answerWith("Useful answer"),
  );
  // The server returns the same message in a new branch of the conversation.
  fixture.branch.mockImplementation(async () => ({
    messages: chat.messages.filter(
      (message: UIMessage) => message.role === "user",
    ),
    threadId: "branch",
    title: "Retry",
  }));
  await write("Find a useful note");
  await press("Send message");
  await vi.waitFor(() =>
    expect(container.querySelector('[role="alert"]')?.textContent).toContain(
      "Could not complete the response",
    ),
  );
  await press("Retry response");
  await vi.waitFor(() =>
    expect(container.textContent).toContain("Useful answer"),
  );
  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(container.textContent?.split("Find a useful note")).toHaveLength(2);
});
