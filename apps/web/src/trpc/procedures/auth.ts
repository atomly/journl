import type { TRPCRouterRecord } from "@trpc/server";

import { accountProcedure, publicProcedure } from "../trpc";

export const authRouter = {
  getSecretMessage: accountProcedure.query(() => {
    return "Hello World";
  }),
  getSession: publicProcedure.query(({ ctx }) => {
    return ctx.session;
  }),
} satisfies TRPCRouterRecord;
