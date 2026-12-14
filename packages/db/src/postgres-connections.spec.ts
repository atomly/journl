import assert from "node:assert/strict";
import { X509Certificate } from "node:crypto";
import test from "node:test";
import { createNotificationClient } from "./postgres-connections.ts";

test("the shared Supabase write URL opens a verified session connection for notifications", () => {
  const host = "aws-0-eu-central-1.pooler.supabase.com";
  const client = createNotificationClient({
    POSTGRES_SSL_MODE: "auto",
    POSTGRES_URL: `postgres://postgres.tenant:demo@${host}:6543/journl?sslmode=require`,
  });
  assert.ok(client);
  assert.equal(client.host, host);
  assert.equal(client.port, 5432);
  assert.equal(client.user, "postgres.tenant");
  assert.equal(client.database, "journl");
  // pg's public typings declare ssl as boolean even when it holds TLS options.
  const ssl: unknown = client.ssl;
  assert.ok(
    ssl && typeof ssl === "object" && "ca" in ssl && typeof ssl.ca === "string",
  );
  assert.equal("rejectUnauthorized" in ssl && ssl.rejectUnauthorized, true);
  assert.match(new X509Certificate(ssl.ca).subject, /CN=Supabase Root 2021 CA/);
});

test("an unknown pooler requires an explicit session endpoint", () => {
  const env = {
    POSTGRES_SSL_MODE: "auto",
    POSTGRES_URL: "postgres://writer@pool.example.com:6543/journl",
  } as const;
  assert.equal(createNotificationClient(env), undefined);
  const client = createNotificationClient({
    ...env,
    POSTGRES_LISTEN_URL: "postgres://reader@session.example.com:15432/journl",
  });
  assert.equal(client?.host, "session.example.com");
  assert.equal(client.port, 15432);
  assert.equal(client.ssl, true);
});
