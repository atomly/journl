import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { titleProtocol } from "~/documents/title-protocol";
import { authenticatedProcedure } from "../trpc";

/**
 * For writing that a browser can send late, such as the title of a page. Who may
 * do that depends on the account, not on the workspace, see `canEditDocument`.
 * A tab that is too old is told to reload.
 */
export const editProcedure = authenticatedProcedure
  .input(
    z.object({
      /**
       * The account that typed the title. Someone else may have signed in
       * since, in another tab. Their account must not decide what happens.
       */
      account: z.string(),
      protocol: z.number().int(),
    }),
  )
  .use(({ ctx, input, next }) => {
    if (input.protocol !== titleProtocol)
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Reload to update the editor.",
      });
    if (input.account !== ctx.session?.user.id)
      throw new TRPCError({
        code: "UNAUTHORIZED",
        message: "Another account is signed in.",
      });
    return next();
  });
