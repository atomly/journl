// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { expect, onTestFinished, test } from "vitest";
import {
  askBeforeDroppingKeptEdits,
  EditorOwnerProvider,
  EditorWritesProvider,
  useEditorWrites,
  type WriteStatus,
} from "./editor-writes";

function Track({ entry }: { entry: WriteStatus }) {
  const writes = useEditorWrites();
  writes?.track(entry);
  return null;
}

function render(children: ReactNode) {
  const root = createRoot(document.createElement("div"));
  const show = (next: ReactNode) =>
    act(() =>
      root.render(
        <EditorWritesProvider>
          <EditorOwnerProvider owner="ada">{next}</EditorOwnerProvider>
        </EditorWritesProvider>,
      ),
    );
  show(children);
  onTestFinished(() => act(() => root.unmount()));
  return show;
}

function unload() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

const entry = (kept: boolean): WriteStatus => ({
  busy: true,
  href: "/pages/1",
  id: "page:1",
  kept,
  status: "offline",
});

test("leaving asks about unsaved edits unless this device keeps them", () => {
  const show = render(<Track entry={entry(false)} />);
  expect(unload()).toBe(true);
  show(<Track entry={entry(true)} />);
  expect(unload()).toBe(false);
});

test("signing out asks once even about kept edits, because it removes them", () => {
  render(<Track entry={entry(true)} />);
  askBeforeDroppingKeptEdits();
  expect(unload()).toBe(true);
  // The user stayed. A later reload keeps the edits again.
  expect(unload()).toBe(false);
});
