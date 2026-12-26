import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { documentProtocol } from "~/documents/protocol";
import { authenticatedProcedure } from "../trpc";

/**
 * For editing documents. Who may do that depends on the account, not on the
 * workspace, see `canEditDocument`. A tab that is too old is told to reload.
 */
export const editProcedure = authenticatedProcedure
  .input(z.object({ protocol: z.number().int() }))
  .use(({ input, next }) => {
    if (input.protocol !== documentProtocol)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Reload to update the editor.",
      });
    return next();
  });
