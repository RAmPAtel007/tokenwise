import "server-only";
import type { Submission } from "@/lib/schemas";
import type { Model } from "@/lib/types";
import { getDb } from "./db";

/** Data access. Route handlers and pages call these; nothing else touches SQL. */

export function getAllModels(): Model[] {
  const rows = getDb().prepare("SELECT data FROM models ORDER BY name").all() as { data: string }[];
  return rows.map((r) => JSON.parse(r.data) as Model);
}

export function getModel(id: string): Model | null {
  const row = getDb().prepare("SELECT data FROM models WHERE id = ?").get(id) as { data: string } | undefined;
  return row ? (JSON.parse(row.data) as Model) : null;
}

export interface StoredSubmission {
  id: number;
  type: Submission["type"];
  modelId: string | null;
  payload: Submission;
  status: "pending" | "accepted" | "rejected";
  createdAt: string;
}

export function createSubmission(s: Submission): StoredSubmission {
  const db = getDb();
  const modelId = s.type === "price_change" ? s.modelId : null;
  const info = db
    .prepare("INSERT INTO submissions (type, model_id, payload) VALUES (?, ?, ?)")
    .run(s.type, modelId, JSON.stringify(s));
  return getSubmission(Number(info.lastInsertRowid))!;
}

export function getSubmission(id: number): StoredSubmission | null {
  const row = getDb().prepare("SELECT * FROM submissions WHERE id = ?").get(id) as Row | undefined;
  return row ? fromRow(row) : null;
}

export function listSubmissions(limit = 50): StoredSubmission[] {
  const rows = getDb().prepare("SELECT * FROM submissions ORDER BY id DESC LIMIT ?").all(limit) as Row[];
  return rows.map(fromRow);
}

interface Row {
  id: number;
  type: Submission["type"];
  model_id: string | null;
  payload: string;
  status: StoredSubmission["status"];
  created_at: string;
}

function fromRow(r: Row): StoredSubmission {
  return { id: r.id, type: r.type, modelId: r.model_id, payload: JSON.parse(r.payload), status: r.status, createdAt: r.created_at };
}
