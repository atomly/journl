import { broker } from "@acme/db/broker";
import { createEvents } from "@acme/events/server";

/** Tells tabs and other processes what happened. See `definitions.ts`. */
export const events = createEvents({ broker });
