import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import { documentProtocol } from "~/documents/protocol";
import { protectedProcedure } from "../trpc";

/** Older Journal tabs omit the protocol. Tell them to reload before reserving a date. */
export const editProcedure = protectedProcedure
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
