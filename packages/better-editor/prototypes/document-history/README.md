# Should the server keep recent versions of a note?

A prototype for comparing two designs. It is not meant to be merged. The
question and the results are in [#700](https://github.com/atomly/journl/issues/700).

A late edit can only be merged safely with the version it was typed on, if
someone moved, removed or retyped blocks since. The designs differ in where the
server gets that version:

- **Without history**, it asks the browser, which sends the edit again with that
  version.
- **With history**, it rebuilds the version from an older full copy and the
  updates saved after it. If the edit is older than that, it asks the browser too.

| File | Contents |
| --- | --- |
| `protocol.ts` | What travels between browser and server. The same for both designs. |
| `history.ts` | Everything that history adds |
| `server.ts` | One note on a server, in memory. `history` switches the design. |
| `client.ts` | One open note in a tab |
| `late-edit.spec.ts` | Both designs keep a late edit, however old |
| `compare.spec.ts` | Time and traffic of a simulated session |
| `measure-log.mjs` | Bytes that PostgreSQL logs for each save |

```sh
pnpm --filter @acme/better-editor exec vitest run --root prototypes/document-history --silent=false
```
