import { describe, expect, test, vi } from "vitest";
import type { EditStorage, UnsentEdits } from "../collaboration/edit-storage";

type StoredTab = { storage: EditStorage; close(): void };
/** A new, empty device. Tabs of it see the same edits. */
type Device = { openTab(account?: string): StoredTab };

let ids = 0;
function unsent(change: Partial<UnsentEdits> = {}): UnsentEdits {
  const id = `edits-${++ids}`;
  const documentId = change.documentId ?? "note";
  const snapshot = { documentId, revision: 3, state: "AAEC" };
  const write = {
    base: 3,
    documentId,
    id: `write-${ids}`,
    stateVector: "AQ==",
    update: "AP8H",
  };
  return {
    documentId,
    edits: [
      { snapshot, write },
      { snapshot, write: { ...write, id: `${write.id}b`, resumes: "AP8H" } },
    ],
    id,
    ...change,
  };
}

/** What every `EditStorage` has to do. */
export function describeEditStorage(name: string, createDevice: () => Device) {
  describe(name, () => {
    test("hands over what a closed tab left, exactly as it was, oldest first", async () => {
      const device = createDevice();
      const closed = device.openTab();
      const left = [unsent(), unsent({ documentId: "other" }), unsent()];
      for (const edits of left) {
        await closed.storage.put(edits);
        await new Promise((resolve) => setTimeout(resolve, 2));
      }
      closed.close();
      expect(await device.openTab().storage.take()).toEqual(left);
    });

    test("leaves edits with a tab that is still open", async () => {
      const device = createDevice();
      const [open, other] = [device.openTab(), device.openTab()];
      await open.storage.put(unsent());
      expect(await other.storage.take()).toEqual([]);
      expect(await open.storage.take()).toEqual([]);
      open.close();
      expect(await other.storage.take()).toHaveLength(1);
    });

    test("hands each one to a single tab, also if two ask at once", async () => {
      const device = createDevice();
      const closed = device.openTab();
      for (let i = 0; i < 5; i++) await closed.storage.put(unsent());
      closed.close();
      const tabs = Array.from({ length: 4 }, () => device.openTab());
      const taken = await Promise.all(tabs.map((tab) => tab.storage.take()));
      expect(taken.flat()).toHaveLength(5);
      expect(new Set(taken.flat().map(({ id }) => id)).size).toBe(5);
    });

    test("keeps what was taken until it is removed", async () => {
      const device = createDevice();
      const closed = device.openTab();
      const [first, second] = [unsent(), unsent()];
      await closed.storage.put(first);
      await closed.storage.put(second);
      closed.close();

      const crashed = device.openTab();
      const taken = await crashed.storage.take();
      expect(taken).toHaveLength(2);
      await crashed.storage.remove(first.id);
      crashed.close();
      expect(await device.openTab().storage.take()).toEqual([second]);
    });

    test("replaces edits with the same ID, and the last one stays", async () => {
      const device = createDevice();
      const tab = device.openTab();
      const versions = [1, 2, 3].map(() => unsent({ id: "same" }));
      // Nobody waits for the one before.
      await Promise.all(versions.map((edits) => tab.storage.put(edits)));
      tab.close();
      expect(await device.openTab().storage.take()).toEqual([versions[2]]);
    });

    test("counts documents, in every tab", async () => {
      const device = createDevice();
      const [here, there] = [device.openTab(), device.openTab()];
      expect(await here.storage.count()).toBe(0);
      await here.storage.put(unsent());
      await there.storage.put(unsent());
      await there.storage.put(unsent({ documentId: "other" }));
      expect(await here.storage.count()).toBe(2);
    });

    test("clearing deletes everything and tells every tab, and can go on", async () => {
      const device = createDevice();
      const [here, there] = [device.openTab(), device.openTab()];
      const told = { here: vi.fn(), stopped: vi.fn(), there: vi.fn() };
      here.storage.onClear(told.here);
      there.storage.onClear(told.there);
      there.storage.onClear(told.stopped)();
      await here.storage.put(unsent());
      await there.storage.put(unsent());

      await here.storage.clear();
      await vi.waitFor(() => expect(told.there).toHaveBeenCalledOnce());
      expect(told.here).toHaveBeenCalledOnce();
      expect(told.stopped).not.toHaveBeenCalled();
      expect(await there.storage.count()).toBe(0);

      await there.storage.put(unsent());
      expect(await here.storage.count()).toBe(1);
    });

    test("keeps accounts apart", async () => {
      const device = createDevice();
      const [ada, bob] = [device.openTab("ada"), device.openTab("bob")];
      const told = vi.fn();
      bob.storage.onClear(told);
      const theirs = unsent();
      await ada.storage.put(unsent({ id: theirs.id }));
      await bob.storage.put(theirs);
      await ada.storage.clear();
      expect(await ada.storage.count()).toBe(0);
      expect(await bob.storage.count()).toBe(1);
      ada.close();
      bob.close();
      expect(await device.openTab("ada").storage.take()).toEqual([]);
      expect(await device.openTab("bob").storage.take()).toEqual([theirs]);
      expect(told).not.toHaveBeenCalled();
    });
  });
}
