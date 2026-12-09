import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";
import seed from "@/data/models.seed.json";
import type { Model } from "@/lib/types";

/**
 * SQLite storage (one file, zero setup).
 *
 * - `models`      — the catalog, seeded from src/data/models.seed.json on first run
 * - `submissions` — community "new model" / "price change" reports
 *
 * The database is created and seeded automatically, so `npm run dev` is the
 * only setup step. Set TOKENWISE_DB=:memory: for an isolated in-memory DB
 * (the test suite does this).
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
  data               TEXT NOT NULL            -- full model JSON
);
CREATE INDEX IF NOT EXISTS models_provider_idx ON models (provider_id);

CREATE TABLE IF NOT EXISTS submissions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  type        TEXT NOT NULL CHECK (type IN ('new_model','price_change')),
  model_id    TEXT REFERENCES models(id),
  payload     TEXT NOT NULL,                  -- validated submission JSON
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','rejected')),
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS submissions_created_idx ON submissions (created_at DESC);
`;

function open(): Database.Database {
  const file = process.env.TOKENWISE_DB ?? path.join(process.cwd(), "data", "tokenwise.db");
  if (file !== ":memory:") mkdirSync(path.dirname(file), { recursive: true });
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  seedIfEmpty(db);
  return db;
}

function seedIfEmpty(db: Database.Database) {
  const { n } = db.prepare("SELECT COUNT(*) AS n FROM models").get() as { n: number };
  if (n > 0) return;
  const insert = db.prepare(
    `INSERT INTO models (id, name, provider_id, input_price, output_price, context_window, speed_tier, data)
     VALUES (@id, @name, @providerId, @input, @output, @contextWindow, @speedTier, @data)`,
  );
  const insertAll = db.transaction((models: Model[]) => {
    for (const m of models) {
      insert.run({ ...m, input: m.pricing.input, output: m.pricing.output, data: JSON.stringify(m) });
    }
  });
  insertAll(seed.models as Model[]);
}

// One connection per server process (survives Next.js hot reloads in dev).
const g = globalThis as unknown as { __tokenwiseDb?: Database.Database };
export function getDb(): Database.Database {
  g.__tokenwiseDb ??= open();
  return g.__tokenwiseDb;
}

/** Tests only: drop the cached connection so the next call opens a fresh DB. */
export function resetDbForTests() {
  g.__tokenwiseDb?.close();
  g.__tokenwiseDb = undefined;
}
