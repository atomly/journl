import { and, eq, inArray } from "@acme/db";
import {
  Document,
  DocumentReference,
  Folder,
  FolderDeletionOutbox,
  TreeNode,
} from "@acme/db/schema";
import { start } from "workflow/api";
import { z } from "zod/v4";
import { dispatchExploreRefresh } from "~/explore/dispatch";
import { lockExploreOwner, markExploreDirty } from "~/explore/refresh";

import { createTransaction } from "./utils/transaction";

const zFolderContentDeletionInput = z.object({
  documentIds: z.array(z.uuid()),
  folderIds: z.array(z.uuid()),
  jobId: z.uuid().optional(),
  subtreeNodeIds: z.array(z.uuid()),
  workspaceId: z.string().min(1),
});

type FolderContentDeletionInput = z.infer<typeof zFolderContentDeletionInput>;

export async function startFolderContentDeletion(
  input: FolderContentDeletionInput,
) {
  await start(runFolderContentDeletion, [input]);
}

type FolderContentDeletionResult = {
  deletedDocuments: number;
  deletedFolders: number;
  deletedTreeNodes: number;
  success: true;
};

export async function runFolderContentDeletion(
  input: FolderContentDeletionInput,
): Promise<FolderContentDeletionResult> {
  "use workflow";

  const payload = await validateInput(input);

  const { deletedDocuments } = await deleteDocuments({
    documentIds: payload.documentIds,
    workspaceId: payload.workspaceId,
  });

  const { deletedFolders } = await deleteFolders({
    folderIds: payload.folderIds,
    workspaceId: payload.workspaceId,
  });

  const { deletedTreeNodes } = await deleteTreeNodes({
    subtreeNodeIds: payload.subtreeNodeIds,
    workspaceId: payload.workspaceId,
  });

  await dispatchRefresh(payload.workspaceId);
  if (payload.jobId) await completeCleanup(payload.jobId, payload.workspaceId);
  return {
    deletedDocuments,
    deletedFolders,
    deletedTreeNodes,
    success: true,
  };
}

async function completeCleanup(jobId: string, workspaceId: string) {
  "use step";
  await createTransaction(async (tx) => {
    await tx
      .delete(FolderDeletionOutbox)
      .where(
        and(
          eq(FolderDeletionOutbox.id, jobId),
          eq(FolderDeletionOutbox.workspace_id, workspaceId),
        ),
      );
  });
}

async function validateInput(
  input: FolderContentDeletionInput,
): Promise<FolderContentDeletionInput> {
  "use step";

  return zFolderContentDeletionInput.parse(input);
}

async function deleteDocuments(input: {
  documentIds: string[];
  workspaceId: string;
}): Promise<{ deletedDocuments: number }> {
  "use step";

  if (input.documentIds.length === 0) {
    return { deletedDocuments: 0 };
  }

  return await createTransaction(async (tx) => {
    await lockExploreOwner(tx, input.workspaceId);
    await tx
      .delete(DocumentReference)
      .where(
        and(
          eq(DocumentReference.workspace_id, input.workspaceId),
          inArray(DocumentReference.target_document_id, input.documentIds),
          eq(DocumentReference.target_identity, "route"),
        ),
      );
    const deleted = await tx
      .delete(Document)
      .where(
        and(
          eq(Document.workspace_id, input.workspaceId),
          inArray(Document.id, input.documentIds),
        ),
      )
      .returning({ id: Document.id });

    if (deleted.length) await markExploreDirty(tx, input.workspaceId);
    return { deletedDocuments: deleted.length };
  });
}
deleteDocuments.maxRetries = 3;

async function deleteFolders(input: {
  folderIds: string[];
  workspaceId: string;
}): Promise<{ deletedFolders: number }> {
  "use step";

  if (input.folderIds.length === 0) {
    return { deletedFolders: 0 };
  }

  return await createTransaction(async (tx) => {
    const deleted = await tx
      .delete(Folder)
      .where(
        and(
          eq(Folder.workspace_id, input.workspaceId),
          inArray(Folder.id, input.folderIds),
        ),
      )
      .returning({ id: Folder.id });

    return { deletedFolders: deleted.length };
  });
}
deleteFolders.maxRetries = 3;

async function deleteTreeNodes(input: {
  subtreeNodeIds: string[];
  workspaceId: string;
}): Promise<{ deletedTreeNodes: number }> {
  "use step";

  if (input.subtreeNodeIds.length === 0) {
    return { deletedTreeNodes: 0 };
  }

  return await createTransaction(async (tx) => {
    const deleted = await tx
      .delete(TreeNode)
      .where(
        and(
          eq(TreeNode.workspace_id, input.workspaceId),
          inArray(TreeNode.id, input.subtreeNodeIds),
        ),
      )
      .returning({ id: TreeNode.id });

    return { deletedTreeNodes: deleted.length };
  });
}
deleteTreeNodes.maxRetries = 3;

async function dispatchRefresh(workspaceId: string) {
  "use step";
  await dispatchExploreRefresh(workspaceId);
}
