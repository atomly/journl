import type { LocalEditRecord } from "./local-edit-store";
import { describeLocalEditStore } from "./local-edit-store.contract";
import { createMemoryEditStore } from "./memory-edit-store";

describeLocalEditStore({
  async create() {
    const device = new Map<string, LocalEditRecord>();
    return {
      reopen: async () => createMemoryEditStore(device),
      store: createMemoryEditStore(device),
    };
  },
});
