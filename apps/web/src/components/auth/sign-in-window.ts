/** Where signing in ends when it happens in a separate window. */
export const SIGNED_IN_PATH = "/auth/signed-in";

const CHANNEL = "journl-signed-in";

/** Reused, so pressing the button again does not open a second window. */
export const SIGN_IN_WINDOW = "journl-sign-in";
const WINDOW_FEATURES = "popup,width=500,height=700";

/**
 * Open the sign-in page next to this one. Phones open a tab instead.
 *
 * @returns Whether the browser opened it.
 */
export function openSignInWindow(url: string) {
  return window.open(url, SIGN_IN_WINDOW, WINDOW_FEATURES) !== null;
}

/** Tell the other tabs that signing in has finished. */
export function announceSignedIn() {
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(null);
  channel.close();
}

/** Call back when signing in has finished in another window. */
export function onSignedIn(callback: () => void) {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = callback;
  return () => channel.close();
}
