"use client";

import dynamic from "next/dynamic";
import { PageSkeleton } from "./page-skeleton";

export const DynamicPageEditor = dynamic(
  () => import("./page-editor").then((mod) => mod.PageEditor),
  {
    loading: () => <PageSkeleton />,
    ssr: false,
  },
);
