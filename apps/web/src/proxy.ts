import { type NextRequest, NextResponse } from "next/server";
import { workspaceIdFromPath } from "~/workspaces/paths";

/** The URL selects a workspace for server components. Procedures still verify access. */
export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const id = workspaceIdFromPath(request.nextUrl.pathname);
  headers.delete("x-workspace-id");
  if (id) headers.set("x-workspace-id", id);
  const { pathname, search } = request.nextUrl;
  headers.set("x-journl-return-to", pathname + search);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: [
    "/w/:path*",
    "/journal/:path*",
    "/pages/:path*",
    "/folders/:path*",
    "/library/:path*",
    "/explore/:path*",
    "/graph/:path*",
    "/account/:path*",
    "/subscription",
  ],
};
