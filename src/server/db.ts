import "server-only";
import { createClient, type Client } from "@libsql/client";
import { mkdirSync } from "node:fs";
import seed from "@/data/models.seed.json";
import type { Model } from "@/lib/types";

/**
 * SQLite storage through libSQL (the open-source SQLite fork behind Turso).
 * One code path, three environments:
 *
 *   local dev  → file:data/tokenwise.db            (zero setup, auto-created)
 *   tests      → :memory:                           (TOKENWISE_DB=:memory:)
 *   production → TURSO_DATABASE_URL + TURSO_AUTH_TOKEN (hosted SQLite, persistent)
 *
 * On Vercel without Turso configured it falls back to a seeded copy in /tmp
 * ("demo mode"): browsing works fully, submissions are per-instance and
 * temporary. Adding the two env vars makes them persistent, no code change.
 *
 * Tables:
 * - models      — the catalog, seeded from src/data/models.seed.json when empty
 * - submissions — community "new model" / "price change" reports
 */

const SCHEMA = `
CREATE TABLE IF NOT EXISTS models (
  id                 TEXT PRIMARY KEY,
  name               TEXT NOT NULL,
  provider_id        TEXT NOT NULL,
  input_price        REAL NOT NULL CHECK (input_price >= 0),
  output_price       REAL NOT NULL CHECK (output_price >= 0),
  context_window     INTEGER NOT NULL CHECK (context_window > 0),
  speed_tier         TEXT NOT NULL CHECK (speed_tier IN ('fast','balanced','deep')),
  data               TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS models_provider_idx ON models (provider_id);

CREATE TABLE IF NOT EXISTS submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL CHECK (type IN ('new_model','price_change')),
  model_id    TEXT REFERENCES models(id),
  payload     TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS submissions_created_idx ON submissions (created_at DESC);
`;

export type StorageMode = "turso" | "local" | "demo" | "memory";

function connectionConfig(): { url: string; authToken?: string; mode: StorageMode } {
  if (process.env.TURSO_DATABASE_URL) {
    return { url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN, mode: "turso" };
  }
  if (process.env.TOKENWISE_DB === ":memory:") return { url: ":memory:", mode: "memory" };
  if (process.env.VERCEL) return { url: "file:/tmp/tokenwise.db", mode: "demo" };
  mkdirSync("data", { recursive: true });
  return { url: `file:${process.env.TOKENWISE_DB ?? "data/tokenwise.db"}`, mode: "local" };
}

/**
 * Forward-only migrations, tracked in a tiny `meta` table so existing
 * databases (a dev's local file, a Turso instance) upgrade in place.
 */
const MIGRATIONS: { version: number; sql: string }[] = [
  {
    // v2: moderation fields + price history.
    version: 2,
    sql: `
      ALTER TABLE submissions ADD COLUMN reviewed_at TEXT;
      ALTER TABLE submissions ADD COLUMN review_note TEXT;
      CREATE TABLE IF NOT EXISTS price_history (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        model_id            TEXT NOT NULL REFERENCES models(id),
        input_price         REAL NOT NULL,
        output_price        REAL NOT NULL,
        source              TEXT NOT NULL CHECK (source IN ('seed','submission')),
        submission_id       INTEGER REFERENCES submissions(id),
        effective_at        TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS price_history_model_idx ON price_history (model_id, effective_at);
      -- Every model starts with its seed price as the first history point.
      INSERT INTO price_history (model_id, input_price, output_price, source, effective_at)
        SELECT id, input_price, output_price, 'seed', '${seed.snapshotDate}T00:00:00.000Z' FROM models;
    `,
  },
];

async function migrate(client: Client) {
  await client.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const { rows } = await client.execute("SELECT value FROM meta WHERE key = 'schema_version'");
  let version = rows[0] ? Number(rows[0].value) : 1;
  for (const m of MIGRATIONS) {
    if (m.version <= version) continue;
    // batch("write") is a single transaction on a local file and on Turso alike.
    const statements = m.sql
      .split(";")
      .map((s) => s.replace(/--.*$/gm, "").trim())
      .filter(Boolean);
    await client.batch(
      [
        ...statements,
        { sql: "INSERT INTO meta (key, value) VALUES ('schema_version', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", args: [String(m.version)] },
      ],
      "write",
    );
    version = m.version;
  }
}

async function open(): Promise<Client> {
  const { url, authToken } = connectionConfig();
  const client = createClient({ url, authToken });
  await client.executeMultiple(SCHEMA);
  await seedIfEmpty(client);
  await migrate(client);
  return client;
}

async function seedIfEmpty(client: Client) {
  const { rows } = await client.execute("SELECT COUNT(*) AS n FROM models");
  if (Number(rows[0].n) > 0) return;
  // One atomic batch: either the whole catalog lands or none of it does.
  // (Seed price-history rows are added by migration v2, which runs next.)
  await client.batch(
    (seed.models as Model[]).map((m) => ({
      sql: `INSERT OR IGNORE INTO models (id, name, provider_id, input_price, output_price, context_window, speed_tier, data)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [m.id, m.name, m.providerId, m.pricing.input, m.pricing.output, m.contextWindow, m.speedTier, JSON.stringify(m)],
    })),
    "write",
  );
}

// One client per server process; concurrent first requests share the same init promise.
const g = globalThis as unknown as { __tokenwiseDb?: Promise<Client> };
export function getDb(): Promise<Client> {
  g.__tokenwiseDb ??= open().catch((err) => {
    g.__tokenwiseDb = undefined; // allow a retry on the next request
    throw err;
  });
  return g.__tokenwiseDb;
}

export function storageMode(): StorageMode {
  return connectionConfig().mode;
}

/** Tests only: drop the cached client so the next call opens a fresh DB. */
export async function resetDbForTests() {
  const c = await g.__tokenwiseDb?.catch(() => undefined);
  c?.close();
  g.__tokenwiseDb = undefined;
}
