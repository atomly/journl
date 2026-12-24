import { authClient } from "./client";

/** Ask the server again whether this browser is still signed in. */
export function recheckSession() {
  authClient.$store.notify("$sessionSignal");
}
