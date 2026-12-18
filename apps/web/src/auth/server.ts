import { initAuth } from "@acme/auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { enqueueStripeEvent } from "~/workflows/stripe-events";
import { env } from "../env";
import { urlEnv } from "../env.server";

export const auth = initAuth({
  appName: "Journl",
  baseUrl: urlEnv.AUTH_BASE_URL,
  disableRateLimit: env.AUTH_RATE_LIMIT === "off",
  githubClientId: env.AUTH_GITHUB_ID,
  githubClientSecret: env.AUTH_GITHUB_SECRET,
  googleClientId: env.AUTH_GOOGLE_ID,
  googleClientSecret: env.AUTH_GOOGLE_SECRET,
  onStripeEvent: enqueueStripeEvent,
  productionUrl: urlEnv.AUTH_PRODUCTION_URL,
  secret: env.AUTH_SECRET,
  stripeSecretKey: env.STRIPE_SECRET_KEY,
  stripeWebhookSecret: env.STRIPE_WEBHOOK_SECRET,
  trustedOrigins: urlEnv.AUTH_TRUSTED_ORIGINS,
});

export const getSession = cache(async () =>
  auth.api.getSession({ headers: await headers() }),
);
export type Session = NonNullable<Awaited<ReturnType<typeof getSession>>>;

export const getUser = cache(async () => {
  const session = await getSession();
  if (!session?.user) {
    return redirect("/");
  }
  return session.user;
});
export type User = Awaited<ReturnType<typeof getUser>>;
