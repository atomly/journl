"use client";
import { useMemo, useState } from "react";
import { ExploreOwnerContext } from "./explore-state";

export function ExploreStateProvider({
  owner,
  children,
}: {
  owner?: string;
  children: React.ReactNode;
}) {
  // Back within Explore can restore its lists. Leaving the workspace
  // unmounts this layout and discards the views, including scroll offsets.
  const [views] = useState(() => new Map<string, string>());
  const value = useMemo(() => ({ owner, views }), [owner, views]);
  return (
    <ExploreOwnerContext.Provider key={owner} value={value}>
      {children}
    </ExploreOwnerContext.Provider>
  );
}
