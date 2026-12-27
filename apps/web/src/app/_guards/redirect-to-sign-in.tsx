"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** Opens sign-in, which returns to the current page afterwards. */
export function RedirectToSignIn() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const router = useRouter();
  useEffect(() => {
    const page = search ? `${pathname}?${search}` : pathname;
    router.replace(`/auth/sign-in?redirectTo=${encodeURIComponent(page)}`);
  }, [pathname, router, search]);
  return null;
}
