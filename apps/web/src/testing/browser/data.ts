export const browserFixture = {
  /** A saved day of the other owner, with one block of almost every type. */
  blockTypesDate: "2021-03-14",
  cluster: "00000000-0000-4000-8000-000000000354",
  email: "browser-owner@example.invalid",
  inviteCode: "BROWSERINVITE",
  longJournalDate: "2000-01-01",
  otherEmail: "browser-other@example.invalid",
  otherOwner: "browser-other",
  owner: "browser-owner",
  paginationEmail: "journal-pagination@example.invalid",
  paginationOwner: "journal-pagination",
  password: "disposable-browser-password-354",
  scrollEmail: "journal-scroll@example.invalid",
  scrollOwner: "journal-scroll",
  workspaceEmail: "workspace-review@example.invalid",
  workspaceOwner: "workspace-review",
};
export const fixtureId = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
