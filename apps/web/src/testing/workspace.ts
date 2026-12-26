import type { WorkspaceScope, WorkspaceSelection } from "~/ai/workspace-scope";

/** The only workspace of a person who never made another one. */
export const testWorkspace = {
  id: "10000000-0000-4000-8000-000000000001",
  name: "Personal",
};

/** What the browser sends to Ask Journl by default. */
export const testWorkspaceSelection: WorkspaceSelection = {
  activeId: testWorkspace.id,
  readFrom: "all",
};

/** The same choice, once the server checked it. */
export const testWorkspaceScope: WorkspaceScope = {
  active: testWorkspace,
  sources: [testWorkspace],
  unrestricted: true,
};
