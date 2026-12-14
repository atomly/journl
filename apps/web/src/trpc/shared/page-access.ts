import { and, eq, or, sql } from "@acme/db";
import { Page, PageCollaborator } from "@acme/db/schema";

export function canEditPage(userId: string) {
  return or(
    eq(Page.user_id, userId),
    sql`exists (select 1 from ${PageCollaborator} as editor
      where editor.page_id = ${Page.id} and editor.user_id = ${userId})`,
  );
}

export function editablePage(pageId: string, userId: string) {
  return and(eq(Page.id, pageId), canEditPage(userId));
}
