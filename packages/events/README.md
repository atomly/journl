# @acme/events

Tell the rest of an application what happened, on the server and in the browser.

```ts
// Describe it once. Any Standard Schema works.
export const pageRenamed = defineEvent(
  "page.renamed",
  z.object({ documentId: z.uuid() }),
);

// Publish it in the transaction that makes the change.
await events.publish(pageRenamed, { documentId }, { to: workspaceId, tx });

// Hear it in the browser.
useEvent(pageRenamed, ({ documentId }) => showNewName(documentId));

// Hear it on the server.
events.on(pageRenamed, ({ documentId }) => refresh(documentId));
```

Say what happened, not what a listener should do. Send IDs, and let the listener
read the rest.

## Delivery is live

Nothing is stored. A tab misses what happens while it is hidden or offline, and
between loading the page and its first stream. `<EventsProvider onConnect={readAgain}>`
says when to read the current data, at first and after each pause.

## Set it up

`createEvents({ broker })` needs a [broker](src/server.ts): `publish` sends a
message when a transaction commits, and `subscribe` receives every message. It
also says when the connection is back after a gap. The open streams then end, and
each browser opens a new one and reads its data again.

A browser reads `events.stream({ signal, topics })` over any connection that
carries an async iterable, such as a tRPC subscription:

```ts
follow: authenticatedProcedure.subscription(({ ctx, signal }) =>
  events.stream({ signal, topics: () => workspacesOf(ctx) }),
),
```

`topics` says who the person is to this application. It is asked again before
anything is sent.

`<EventsProvider connect={connect} onConnect={readAgain}>` opens the stream in the browser. It opens
the next one before a stream ends, and none while the tab is hidden.
