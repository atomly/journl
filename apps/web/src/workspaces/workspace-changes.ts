// A signal carries no content or account IDs. Each tab checks its own access
// and reloads its own data, keeping its current URL and pending saves.
const channelName = "journl-workspace-changes";
let channel: BroadcastChannel | undefined;

export function listenForWorkspaceChanges(
  onChange: (content: boolean) => void,
) {
  if (typeof BroadcastChannel === "undefined") return;
  const current = new BroadcastChannel(channelName);
  channel = current;
  current.onmessage = ({ data }) => onChange(data === "content");
  return () => {
    current.close();
    if (channel === current) channel = undefined;
  };
}

export function notifyWorkspaceChanges(kind: "content" | "list") {
  channel?.postMessage(kind);
}
