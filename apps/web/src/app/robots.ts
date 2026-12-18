import type { MetadataRoute } from "next";
import { urlEnv } from "~/env.server";

export default function robots(): MetadataRoute.Robots {
  return {
    host: urlEnv.SITE_URL,
    rules: {
      allow: "/",
      userAgent: "*",
    },
    sitemap: `${urlEnv.SITE_URL}/sitemap.xml`,
  };
}
