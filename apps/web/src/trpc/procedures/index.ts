import { createTRPCRouter } from "../trpc";
import { chatRouter } from "./chat";
import { documentRouter } from "./document";
import { eventsRouter } from "./events";
import { exploreRouter } from "./explore";
import { foldersRouter } from "./folders";
import { inviteRouter } from "./invite";
import { journalRouter } from "./journal";
import { notesRouter } from "./notes";
import { pagesRouter } from "./pages";
import { referencesRouter } from "./references";
import { subscriptionRouter } from "./subscription";
import { treeRouter } from "./tree";
import { usageRouter } from "./usage";
import { workspaceRouter } from "./workspace";

export const apiRouter = createTRPCRouter({
  chat: chatRouter,
  document: documentRouter,
  events: eventsRouter,
  explore: exploreRouter,
  folders: foldersRouter,
  invite: inviteRouter,
  journal: journalRouter,
  notes: notesRouter,
  pages: pagesRouter,
  references: referencesRouter,
  subscription: subscriptionRouter,
  tree: treeRouter,
  usage: usageRouter,
  workspace: workspaceRouter,
});

export type ApiRouter = typeof apiRouter;
