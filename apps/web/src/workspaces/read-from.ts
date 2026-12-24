import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { listWorkspaces } from "./server";

type Reader = {
  db: Parameters<typeof listWorkspaces>[0];
  session: { user: { id: string } };
  workspaceId: string;
};

/** Which workspaces a search looks through. */
export const zReadFrom = z
  .union([z.literal("all"), z.array(z.uuid())])
  .optional()
  .describe('Workspaces to read, or "all". The open one if absent.');

/** The chosen workspaces, once it is clear that the person may read them. */
export async function readableWorkspaces(
  { db, session, workspaceId }: Reader,
  readFrom: z.infer<typeof zReadFrom> = [workspaceId],
) {
  const workspaces = await listWorkspaces(db, session.user.id);
  if (readFrom === "all") return workspaces;
  const chosen = new Set(readFrom);
  const readable = workspaces.filter(({ id }) => chosen.has(id));
  if (readable.length !== chosen.size)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Workspace unavailable",
    });
  return readable;
}
