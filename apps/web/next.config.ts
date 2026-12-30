import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";
import {
  env,
  loadWorkflowEnvironmentVariables,
  parseNextDevOrigins,
} from "~/env";

loadWorkflowEnvironmentVariables();

const config: NextConfig = {
  allowedDevOrigins: parseNextDevOrigins(env.AUTH_DEV_ORIGINS),
  // Floating shell controls occupy the indicator corners. Errors still surface.
  devIndicators: false,
  experimental: {
    turbopackFileSystemCacheForDev: !env.CI,
  },
  // Route handlers and server-rendered pages must share the same Yjs constructors.
  serverExternalPackages: ["yjs"],
  transpilePackages: [
    "@acme/better-editor",
    "@acme/document",
    "@acme/references",
    "@acme/auth",
    "@acme/db",
    "@acme/env",
    "@acme/events",
    "@acme/graph",
    "@acme/ui",
  ],
  typescript: {
    ignoreBuildErrors: true,
  },
};

export default withWorkflow(config);
