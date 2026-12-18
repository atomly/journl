import { sleep } from "workflow";
import { recoverExploreOutbox } from "~/explore/dispatch";
import { refreshExploreSnapshot } from "~/explore/snapshots";
import { recoverDocumentEmbeddings } from "./document-embedding-outbox";
import { recoverFolderDeletionOutbox } from "./folder-deletion-outbox";

export async function runExploreRefresh(userId: string) {
  "use workflow";
  await sleep("5s");
  for (let attempt = 0; attempt < 24; attempt++) {
    const result = await refreshStep(userId);
    if (
      result === "published" ||
      result === "current" ||
      result === "superseded"
    )
      return result;
    await sleep(result === "busy" ? "30s" : "5s");
  }
  return "pending";
}
async function refreshStep(userId: string) {
  "use step";
  return refreshExploreSnapshot(userId);
}
export async function runExploreOutboxRecovery() {
  "use workflow";
  await recoverOutbox();
}
async function recoverOutbox() {
  "use step";
  await Promise.all([
    recoverExploreOutbox(),
    recoverFolderDeletionOutbox(),
    recoverDocumentEmbeddings(),
  ]);
}
