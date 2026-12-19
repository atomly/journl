import {
  boolean,
  snakeCase,
  text,
  timestamp,
  varchar,
} from "drizzle-orm/pg-core";
import { TEXT_LIMITS } from "../constants/resource-limits.ts";

export const user = snakeCase.table.withRLS("user", {
  id: text("id").primaryKey(),
  name: varchar("name", { length: TEXT_LIMITS.NAME }).notNull(),
  email: varchar("email", { length: TEXT_LIMITS.EMAIL }).notNull().unique(),
  emailVerified: boolean("email_verified")
    .$defaultFn(() => false)
    .notNull(),
  stripeCustomerId: varchar("stripe_customer_id", {
    length: TEXT_LIMITS.STRIPE_ID,
  }),
  image: varchar("image", { length: TEXT_LIMITS.AVATAR_IMAGE }),
  createdAt: timestamp("created_at")
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
  updatedAt: timestamp("updated_at")
    .$defaultFn(() => /* @__PURE__ */ new Date())
    .notNull(),
});
export type User = typeof user.$inferSelect;
