import { createEnv } from "@t3-oss/env-nextjs";
import { z } from "zod";

export function authEnv() {
  return createEnv({
    experimental__runtimeEnv: {},
    server: {
      AUTH_DEV_ORIGINS: z.string().optional(),
      AUTH_DEV_PROXY_URL: z.url().optional(),
      AUTH_GITHUB_ID: z.string().min(1),
      AUTH_GITHUB_SECRET: z.string().min(1),
      AUTH_GOOGLE_ID: z.string().min(1),
      AUTH_GOOGLE_SECRET: z.string().min(1),
      /**
       * `off` turns off better-auth's request rate limit, for example for
       * automated browser tests that sign in many times from one address.
       * Unset keeps better-auth's default: on in production, off in development.
       */
      AUTH_RATE_LIMIT: z.literal("off").optional(),
      AUTH_SECRET:
        process.env.NODE_ENV === "production"
          ? z.string().min(1)
          : z.string().min(1).optional(),
      NODE_ENV: z.enum(["development", "production"]).optional(),
      STRIPE_SECRET_KEY: z.string().min(1),
      STRIPE_WEBHOOK_SECRET: z.string().min(1),
    },
    skipValidation:
      !!process.env.CI || process.env.npm_lifecycle_event === "lint",
  });
}
