import { urlEnv } from "~/env.server";

/**
 * Set the CORS headers for this environment.
 */
export function setCorsHeaders(res: Response) {
  if (urlEnv.CORS_ORIGIN) {
    res.headers.set("Access-Control-Allow-Origin", urlEnv.CORS_ORIGIN);
  }

  // Only allow the methods this endpoint uses.
  res.headers.set("Access-Control-Allow-Methods", "OPTIONS, GET, POST");

  // Only allow the headers that are needed.
  res.headers.set(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization",
  );
}

export function handler() {
  const response = new Response(null, {
    status: 204,
  });
  setCorsHeaders(response);
  return response;
}
