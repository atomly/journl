import { and, eq } from "@acme/db";
import { db } from "@acme/db/client";
import { Page } from "@acme/db/schema";
import { TRPCError } from "@trpc/server";
import { streamDocumentWriter } from "~/ai/server/document-writer";
import {
  InvalidDocumentWriterRequest,
  parseDocumentWriterRequest,
} from "~/ai/server/document-writer-request";
import { handler as corsHandler } from "~/app/api/_cors/cors";
import { withAuthGuard } from "~/auth/guards";
import { collaborationProtocol } from "~/components/editor/collaboration-protocol";
import {
  beginCollaborativeWrite,
  commitPageCollaboration,
} from "~/trpc/procedures/page-collaboration";
import { withUsageGuard } from "~/usage/guards";
import { buildUsageQuotaExceededPayload } from "~/usage/quota-error";

export const maxDuration = 300;

const handler = withAuthGuard(
  withUsageGuard(
    async ({ user, session }, req: Request) => {
      try {
        req.signal.throwIfAborted();
        let body: unknown;
        try {
          body = await req.json();
        } catch {
          throw new InvalidDocumentWriterRequest();
        }
        const request = parseDocumentWriterRequest(body);
        if (request.targetEditor.startsWith("page:")) {
          const page = await db.query.Page.findFirst({
            columns: { collaboration_enabled: true, id: true },
            where: and(
              eq(Page.id, request.targetEditor.slice(5)),
              eq(Page.user_id, user.id),
            ),
          });
          if (!page)
            return Response.json({ error: "Page not found" }, { status: 404 });
          if (page.collaboration_enabled && !request.collaboration)
            return Response.json(
              {
                error: "Reopen the collaborative page before using the writer.",
              },
              { status: 409 },
            );
          if (request.collaboration) {
            const { protocol, revision, runId } = request.collaboration;
            if (protocol !== collaborationProtocol)
              return Response.json(
                { error: "Reload to update the editor." },
                { status: 412 },
              );
            const ctx = { db, session };
            req.signal.throwIfAborted();
            const blocks = await beginCollaborativeWrite(
              ctx,
              page.id,
              runId,
              revision,
            );
            return await streamDocumentWriter({
              commit: (operations) =>
                commitPageCollaboration(
                  ctx,
                  {
                    action: { kind: "generated", operations, revision },
                    id: runId,
                    pageId: page.id,
                    protocol,
                  },
                  req.signal,
                ),
              request: { ...request, blocks },
              signal: req.signal,
              user,
            });
          }
        }
        // A journal target is the authenticated user's date, including an empty
        // day that has no saved row yet. Generation does not create that row.
        req.signal.throwIfAborted();
        return await streamDocumentWriter({
          request,
          signal: req.signal,
          user,
        });
      } catch (error) {
        if (req.signal.aborted) return new Response(null, { status: 499 });
        if (error instanceof InvalidDocumentWriterRequest)
          return Response.json({ error: error.message }, { status: 400 });
        if (error instanceof TRPCError && error.code === "CONFLICT")
          return Response.json({ error: error.message }, { status: 409 });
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
