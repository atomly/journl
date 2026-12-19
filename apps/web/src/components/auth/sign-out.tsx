"use client";

import { Spinner } from "@acme/ui/spinner";
import { cn } from "@acme/ui/utils";
import { useAuth, useSignOut } from "@better-auth-ui/react";
import { useEffect, useRef } from "react";
import { clearPageCacheAction } from "~/app/_actions/clear-page-cache.action";

export type SignOutProps = {
  className?: string;
};

/**
 * Signs the current user out on mount and renders a centered spinner while the operation completes.
 *
 * @param className - Optional additional class names appended to the root element
 * @returns The spinner shown during sign-out
 */
export function SignOut({ className }: SignOutProps) {
  const { authClient, basePaths, navigate, viewPaths } = useAuth();

  const { mutate: signOut } = useSignOut(authClient, {
    onError: () => {
      navigate({
        replace: true,
        to: `${basePaths.auth}/${viewPaths.auth.signIn}`,
      });
    },
    onSuccess: async () => {
      try {
        // Otherwise, going back could still show private pages.
        await clearPageCacheAction();
        navigate({ replace: true, to: "/" });
      } catch {
        // Loading the page clears them too.
        window.location.replace("/");
      }
    },
  });

  const hasSignedOut = useRef(false);

  useEffect(() => {
    if (hasSignedOut.current) return;
    hasSignedOut.current = true;

    signOut();
  }, [signOut]);

  return <Spinner className={cn("m-auto", className)} />;
}
