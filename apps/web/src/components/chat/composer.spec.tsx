// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ChatModel } from "~/ai/chat-models";
import { ComposerModel } from "~/components/chat/composer-context";

const fixture = vi.hoisted(() => ({
  listeners: new Set<() => void>(),
  model: "openai/gpt-5-mini" as ChatModel,
  reasoning: "instant" as "instant" | "thinking",
  revision: 0,
  setReasoning: vi.fn(),
}));
vi.mock("~/components/chat/chat-presentation", () => ({
  useChatActions: () => ({ exceeded: false }),
}));
vi.mock("~/hooks/use-journl-agent", () => ({
  useJournlAgent: () => ({
    getModel: () => fixture.model,
    getReasoning: () => fixture.reasoning,
    getRevision: () => fixture.revision,
    setModel: (model: ChatModel) => {
      fixture.model = model;
      for (const listener of fixture.listeners) listener();
    },
    setReasoning: fixture.setReasoning,
    subscribe: (listener: () => void) => {
      fixture.listeners.add(listener);
      return () => {
        fixture.listeners.delete(listener);
      };
    },
  }),
}));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  fixture.setReasoning.mockReset();
  fixture.reasoning = "instant";
  fixture.setReasoning.mockImplementation((value: "instant" | "thinking") => {
    fixture.reasoning = value;
    for (const listener of fixture.listeners) listener();
  });
  fixture.revision = 0;
  fixture.listeners.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

async function pick(name: string) {
  const trigger = container.querySelector("button");
  await act(async () => trigger?.click());
  const options = Array.from(
    document.querySelectorAll<HTMLElement>("[role=menuitemradio]"),
  );
  await act(async () =>
    options.find((option) => option.textContent === name)?.click(),
  );
  return options.map((option) => option.textContent);
}

test("one button chooses the model and whether it thinks", async () => {
  await act(async () => root.render(<ComposerModel />));
  const trigger = container.querySelector("button");
  expect(trigger?.getAttribute("aria-label")).toBe("Model: GPT-5 Mini");
  expect(await pick("GPT-6 Luna")).toEqual([
    "GPT-5 Mini",
    "GPT-6 Luna",
    "Instant",
    "Thinking",
  ]);
  expect(fixture.model).toBe("openai/gpt-6-luna");
  await pick("Thinking");
  expect(fixture.reasoning).toBe("thinking");
  expect(trigger?.textContent).toBe("GPT-6 Luna");
  expect(trigger?.getAttribute("aria-label")).toBe(
    "Model: GPT-6 Luna, thinking",
  );
});

// The selection-to-chat chip test was removed with the composer chip itself:
// the design review rejected a composer-anchored citation preview because it
// grew the composer and shifted the chat layout while text was selected. The
// selection now drives the floating quote affordance covered by
// ./editor/selection-quote.spec.tsx instead.
