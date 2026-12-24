// @vitest-environment jsdom
import { createEditor } from "@acme/better-editor/engine/editor";
import { journlDocument } from "@acme/document/definition";
import type { Editor } from "@tiptap/core";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { JournlAgentProvider, useJournlAgent } from "./use-journl-agent";

const route = vi.hoisted(() => ({ pathname: "/w/w/pages/first" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));
let current: ReturnType<typeof useJournlAgent>;
let root: Root;
const editors: Editor[] = [];
function Harness() {
  current = useJournlAgent();
  return null;
}
async function render(pathname = route.pathname) {
  route.pathname = pathname;
  await act(async () =>
    root.render(
      <JournlAgentProvider>
        <Harness />
      </JournlAgentProvider>,
    ),
  );
}
function editor() {
  const instance = createEditor({
    definition: journlDocument,
    element: document.createElement("div"),
    extensions: [],
    initialBlocks: [{ content: "Original", id: "block", type: "paragraph" }],
  });
  editors.push(instance);
  return instance;
}
beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  route.pathname = "/w/w/pages/first";
  root = createRoot(document.createElement("div"));
  await render();
});
afterEach(async () => {
  for (const value of editors.splice(0)) value.destroy();
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

test("the actual route selects an unfocused page even before metadata or after stale effect cleanup", () => {
  current.registerEditor("page:first", editor());
  current.setView({ id: "old", name: "page", title: "Old page" });
  expect([...current.getEditors().keys()]).toEqual(["page:first"]);
  current.setView({ name: "other" });
  expect([...current.getEditors().keys()]).toEqual(["page:first"]);
  expect(current.getView()).toMatchObject({ id: "first", name: "page" });
  expect(current.prepareEdits()).toBe(true);
  expect(current.getEditTarget()?.id).toBe("page:first");
});

test("manual navigation cancels a prepared target and cannot silently retarget that request", async () => {
  const first = current.registerEditor("page:first", editor());
  current.registerEditor("page:second", editor());
  current.prepareEdits();
  const captured = current.getEditTarget();
  await render("/w/w/pages/second");
  expect(first.session.getSnapshot().status).toBe("cancelled");
  expect(current.getEditTarget()).toBe(captured);
  expect([...current.getEditors().keys()]).toEqual(["page:second"]);
  expect(current.prepareEdits()).toBe(true);
  expect(current.getEditTarget()?.id).toBe("page:second");
});

test("navigation readiness waits for the route and binds only its confirmed destination", async () => {
  current.registerEditor("page:first", editor());
  current.prepareEdits();
  current.registerEditor("page:second", editor());
  let ready = false;
  const wait = current.whenEditorReady("page:second").then(() => {
    ready = true;
  });
  await Promise.resolve();
  expect(ready).toBe(false);
  await render("/w/w/pages/second");
  await wait;
  expect(current.prepareEdits("page:second")).toBe(true);
  expect(current.getEditTarget()?.id).toBe("page:second");
  await render("/w/w/pages/third");
  expect(current.prepareEdits("page:second")).toBe(false);
  expect(current.getEditTarget()).toBeUndefined();
});

test("one writing run per user request survives navigation/repreparation and cancellation", async () => {
  current.registerEditor("page:first", editor());
  current.registerEditor("page:second", editor());
  expect(current.claimWriteRun()).toBe(false);
  current.beginEditRequest();
  current.prepareEdits();
  expect(current.claimWriteRun()).toBe(true);
  expect(current.claimWriteRun()).toBe(false);
  await render("/w/w/pages/second");
  current.prepareEdits("page:second");
  expect(current.claimWriteRun()).toBe(false);
  current.beginEditRequest();
  expect(current.claimWriteRun()).toBe(true);
  current.beginEditRequest();
  current.cancelEdits();
  expect(current.claimWriteRun()).toBe(false);
});
