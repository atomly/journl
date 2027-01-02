import { DocumentError } from "@acme/better-editor/collaboration/document-transport";
import { db } from "@acme/db/client";
import { after } from "next/server";
import { streamDocumentWriter } from "~/ai/server/document-writer";
import {
  InvalidDocumentWriterRequest,
  parseDocumentWriterRequest,
} from "~/ai/server/document-writer-request";
import {
  includesActiveWorkspace,
  resolveWorkspaceScope,
} from "~/ai/workspace-scope";
import { handler as corsHandler } from "~/app/api/_cors/cors";
import { withAuthGuard } from "~/auth/guards";
import { editorServer, RunSavedError } from "~/documents/editor-server";
import { documentProtocol } from "~/documents/protocol";
import { listWorkspaces } from "~/model/workspace";
import { withUsageGuard } from "~/usage/guards";
import { buildUsageQuotaExceededPayload } from "~/usage/quota-error";

export const maxDuration = 300;

const handler = withAuthGuard(
  withUsageGuard(
    async ({ user }, req: Request) => {
      try {
        req.signal.throwIfAborted();
        let body: unknown;
        try {
          body = await req.json();
        } catch {
          throw new InvalidDocumentWriterRequest();
        }
        const request = parseDocumentWriterRequest(body);
        req.signal.throwIfAborted();
        const workspace = resolveWorkspaceScope(
          await listWorkspaces(db, user.id),
          request.workspace,
        );
        if (!workspace || !includesActiveWorkspace(request.workspace))
          return Response.json(
            { error: "Workspace not available for writing" },
            { status: 403 },
          );
        const workspaceId = workspace.active.id;
        if (request.saveTo) {
          const { documentId, protocol, runId } = request.saveTo;
          if (protocol !== documentProtocol)
            return Response.json(
              { error: "Reload to update the editor." },
              { status: 412 },
            );
          // The assistant only writes in the workspace that is on screen.
          const target = await db.query.Document.findFirst({
            columns: { id: true },
            where: { id: documentId, workspace_id: workspaceId },
          });
          if (!target)
            return Response.json(
              { error: "Document not found" },
              { status: 404 },
            );
          const editor = await editorServer.open(documentId, {
            afterResponse: after,
            run: { id: runId, signal: req.signal },
            userId: user.id,
          });
          const blocks = editor.getBlocks();
          return await streamDocumentWriter({
            async commit(operations) {
              try {
                await editor.update(operations);
              } catch (error) {
                if (!(error instanceof RunSavedError)) throw error;
                return { changed: true };
              }
              return { changed: editor.getBlocks() !== blocks };
            },
            request: { ...request, blocks },
            signal: req.signal,
            user,
          });
        }
        if (request.targetEditor.startsWith("page:")) {
          const page = await db.query.Page.findFirst({
            columns: { id: true },
            where: {
              id: request.targetEditor.slice("page:".length),
              user_id: user.id,
              workspace_id: workspaceId,
            },
          });
          if (!page)
            return Response.json({ error: "Page not found" }, { status: 404 });
        }
        // A journal target is the authenticated user's date, including an empty
        // day that has no saved row yet. Generation does not create that row.
        return await streamDocumentWriter({
          request,
          signal: req.signal,
          user,
        });
      } catch (error) {
        if (req.signal.aborted) return new Response(null, { status: 499 });
        if (error instanceof InvalidDocumentWriterRequest)
          return Response.json({ error: error.message }, { status: 400 });
        if (error instanceof DocumentError && error.reason === "missing")
          return Response.json(
            { error: "Document not found" },
            { status: 404 },
          );
        console.error("[ai.document-writer] request failed", error);
        return Response.json(
          { error: "The writing assistant is unavailable. Please retry." },
          { status: 500 },
        );
      }
    },
    {
      onUsageLimitExceeded: (error) =>
        Response.json(buildUsageQuotaExceededPayload(error.status), {
          status: 429,
        }),
    },
  ),
  { onUnauthorized: () => new Response("Unauthorized", { status: 401 }) },
);

export { corsHandler as OPTIONS, handler as POST };
