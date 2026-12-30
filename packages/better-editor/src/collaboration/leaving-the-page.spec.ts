// @vitest-environment jsdom

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { connectDocument } from "../testing/connected-documents";
import { type DocumentOperation, testDocument } from "../testing/contract";
import { createDevice } from "../testing/memory-storage";
import { createCollaborativeDocument } from "./collaborative-document";
import type { EditStorage } from "./edit-storage";

const say = (id: string, content: string): DocumentOperation => ({
  data: { content, type: "paragraph" },
  id,
  type: "update",
});

/** Whether the browser asks before it closes the page. */
function asksBeforeLeaving() {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event.defaultPrevented;
}

function openNote(storage?: EditStorage) {
  const { connect, snapshot } = connectDocument("a", "b");
  const { network, reconnect, transport } = connect();
  const document = createCollaborativeDocument({
    definition: testDocument,
    snapshot,
    storage,
    transport,
  });
  document.sync();
  return { document, network, reconnect };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test("the browser asks before leaving while an edit is only in memory", async () => {
  const { document } = openNote();
  expect(asksBeforeLeaving()).toBe(false);
  document.edit([say("a", "Unsent")]);
  expect(asksBeforeLeaving()).toBe(true);
  await document.saveNow();
  expect(asksBeforeLeaving()).toBe(false);
});

test("the browser does not ask once the edit is on the device", async () => {
  const device = createDevice();
  const { document, network } = openNote(device.openTab());
  network.online = false;
  document.edit([say("a", "Unsent")]);
  expect(asksBeforeLeaving()).toBe(true);
  await vi.advanceTimersByTimeAsync(1);
  expect(device.kept.size).toBe(1);
  expect(asksBeforeLeaving()).toBe(false);
});

test("the browser asks if the device has no room, until the edit is saved", async () => {
  const storage: EditStorage = {
    ...createDevice().openTab(),
    put: async () => {
      throw new DOMException("Full", "QuotaExceededError");
    },
  };
  const { document, network, reconnect } = openNote(storage);
  network.online = false;
  document.edit([say("a", "Unsent")]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(asksBeforeLeaving()).toBe(true);
  await reconnect();
  await vi.advanceTimersByTimeAsync(5000);
  expect(asksBeforeLeaving()).toBe(false);
});

test("the last letters are stored when the page closes, without waiting", async () => {
  const tab = createDevice().openTab();
  const stored: number[] = [];
  let finish = () => {};
  const storage: EditStorage = {
    ...tab,
    // The first write takes long.
    put: (edits) => {
      stored.push(edits.edits.length);
      return new Promise((resolve) => {
        finish = resolve;
      });
    },
  };
  const { document } = openNote(storage);
  document.edit([say("a", "One")]);
  await vi.advanceTimersByTimeAsync(1);
  document.edit([say("b", "Two")]);
  expect(stored).toHaveLength(1);
  window.dispatchEvent(new Event("pagehide"));
  expect(stored).toHaveLength(2);
  finish();
});
