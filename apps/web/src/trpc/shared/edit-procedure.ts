import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { documentProtocol } from "~/documents/protocol";
import { accountProcedure } from "../trpc";

/**
 * For editing documents. Who may do that depends on the account, not on the
 * workspace, see `canEditDocument`. A tab that is too old is told to reload.
 */
export const editProcedure = accountProcedure
  .input(
    z.object({
      protocol: z.preprocess(
        (version: number) => version ?? 0,
        z.number().int(),
      ),
    }),
  )
  .use(({ input, next }) => {
    if (input.protocol !== documentProtocol)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Reload to update the editor.",
      });
    return next();
  });
