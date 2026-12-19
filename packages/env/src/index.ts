import type { output, ZodType } from "zod";

type Schema = Record<string, ZodType>;
type Values<TSchema extends Schema> = {
  readonly [Name in keyof TSchema]: output<TSchema[Name]>;
};
type Combined<TEnvs extends readonly object[]> = TEnvs extends readonly [
  infer First,
  ...infer Rest extends readonly object[],
]
  ? First & Combined<Rest>
  : unknown;
type RuntimeValue = string | number | boolean | undefined;

/**
 * Read and validate settings once, when an app or package starts.
 *
 * In the browser, reading a `server` setting throws. Only `shared` settings are
 * available there.
 *
 * CI builds without real settings, so a missing or invalid one does not fail
 * there and keeps its original value. Defaults and transforms still apply.
 *
 * @param options.server - Settings that only the server may read.
 * @param options.shared - Settings that the browser may read too.
 * @param options.runtimeEnv - Values to use instead of those in `process.env`.
 *   It must list every `shared` setting as `process.env.NAME`, because bundlers
 *   only replace that exact text in browser code. Add values worked out from
 *   other settings here too.
 * @param options.extends - Settings of packages to include.
 * @throws If a setting is missing or invalid. The message names each one.
 */
export function createEnv<
  TServer extends Schema,
  TShared extends Schema = Record<never, never>,
  const TExtends extends readonly object[] = [],
>(options: {
  server: TServer;
  shared?: TShared;
  runtimeEnv: Record<keyof TShared, RuntimeValue> &
    Partial<Record<keyof TServer, RuntimeValue>>;
  extends?: TExtends;
}) {
  const shared: Schema = options.shared ?? {};
  const isBrowser = "window" in globalThis;
  // biome-ignore lint/style/noProcessEnv: This is where settings are read.
  const source = process.env;
  const values: Record<string, unknown> = { ...source, ...options.runtimeEnv };

  const env = {};
  // Copy definitions, not values, so reading a server setting still throws.
  for (const other of options.extends ?? [])
    Object.defineProperties(env, Object.getOwnPropertyDescriptors(other));

  const problems: string[] = [];
  for (const [name, schema] of Object.entries({
    ...options.server,
    ...shared,
  })) {
    if (isBrowser && !(name in shared)) {
      Object.defineProperty(env, name, {
        configurable: true,
        get() {
          throw new Error(
            `${name} is a server setting. The browser cannot read it.`,
          );
        },
      });
      continue;
    }
    const result = schema.safeParse(values[name]);
    if (!result.success)
      problems.push(
        `${name}: ${result.error.issues.map((issue) => issue.message).join(", ")}`,
      );
    Object.defineProperty(env, name, {
      configurable: true,
      enumerable: true,
      value: result.success ? result.data : values[name],
    });
  }

  if (problems.length && !source.CI)
    throw new Error(`Invalid environment variables:\n${problems.join("\n")}`);

  type Own = Values<TServer> & Values<TShared>;
  // biome-ignore lint/nursery/noUnsafeTypeAssertion: The settings are defined by name above, which TypeScript cannot follow.
  return env as Omit<Combined<TExtends>, keyof Own> & Own;
}
