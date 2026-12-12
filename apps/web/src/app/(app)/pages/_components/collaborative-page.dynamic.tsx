"use client";

import dynamic from "next/dynamic";
import { PageSkeleton } from "./page-skeleton";

export const DynamicCollaborativePage = dynamic(
  () => import("./collaborative-page").then((mod) => mod.CollaborativePage),
  { loading: PageSkeleton, ssr: false },
);
