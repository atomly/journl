"use client";

import dynamic from "next/dynamic";

export const DynamicCollaborativePage = dynamic(
  () => import("./collaborative-page").then((mod) => mod.CollaborativePage),
  { ssr: false },
);
