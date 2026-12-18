import type { MetadataRoute } from "next";
import { urlEnv } from "~/env.server";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = urlEnv.SITE_URL.replace(/\/$/, "");
  const now = new Date();

  return [
    {
      changeFrequency: "weekly",
      lastModified: now,
      priority: 1,
      url: `${baseUrl}/`,
    },
    { url: `${baseUrl}/privacy` },
    { url: `${baseUrl}/terms` },
    {
      changeFrequency: "monthly",
      lastModified: now,
      priority: 0.7,
      url: `${baseUrl}/auth/sign-in`,
    },
    {
      changeFrequency: "monthly",
      lastModified: now,
      priority: 0.7,
      url: `${baseUrl}/invite`,
    },
  ];
}
