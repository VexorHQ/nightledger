// src/store.mjs
// Persistence (F2/F4-ready)

import { DatabaseSync } from "node:sqlite";

export function openStore(path) {
  const db = new DatabaseSync(path);

  db.exec("PRAGMA journal_mode = WAL;");
  db.exec("PRAGMA synchronous = FULL;");

  db.exec(`
    CREATE TABLE IF NOT EXISTS events (
      provider TEXT,
      event_id TEXT,
      arrival_seq INTEGER,
      business_ts TEXT,
      type TEXT,
      payload_json TEXT,
      provenance TEXT,
      PRIMARY KEY (provider, event_id)
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      business_id TEXT UNIQUE,
      kind TEXT,
      amount_minor INTEGER,
      order_id TEXT,
      payment_id TEXT,
      event_ref TEXT,
      posted_at TEXT
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS exceptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT,
      business_id TEXT,
      amount_minor INTEGER,
      status TEXT,
      detail TEXT,
      citations_json TEXT,
      created_at TEXT,
      UNIQUE(kind, business_id)
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS checkpoints (
      run_id TEXT PRIMARY KEY,
      feed_cursor_arrival_seq INTEGER,
      updated_at TEXT
    );
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      run_id TEXT PRIMARY KEY,
      started_at TEXT,
      heartbeat_at TEXT,
      recoveries_json TEXT,
      verdict TEXT
    );
  `);

  return db;
}

export function updateHeartbeat(store, runId) {
  const now = new Date().toISOString();
  store.prepare("UPDATE runs SET heartbeat_at = ? WHERE run_id = ?").run(now, runId);
}

export function recordRecovery(store, runId, error) {
  const run = store.prepare("SELECT recoveries_json FROM runs WHERE run_id = ?").get(runId);
  const recoveries = run?.recoveries_json ? JSON.parse(run.recoveries_json) : [];
  recoveries.push({ at: new Date().toISOString(), error: error?.message || String(error) });
  store.prepare("UPDATE runs SET recoveries_json = ? WHERE run_id = ?").run(JSON.stringify(recoveries), runId);
}
