import { createEnv } from "@acme/env";
import { z } from "zod";

export const env = createEnv({
  runtimeEnv: {
    NODE_ENV: process.env.NODE_ENV,
  },
  server: {
    STRIPE_WEBHOOK_PORT: z.string().transform(Number).default(3000),
  },
  shared: {
    NODE_ENV: z
      .enum(["development", "production", "test"])
      .default("development"),
  },
});
