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
      verdict TEXT
    );
  `);

  return db;
}
