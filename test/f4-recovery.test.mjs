// test/f4-recovery.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { generateFeed } from "../src/feed.mjs";
import { openStore } from "../src/store.mjs";
import { reconcile } from "../src/reconcile.mjs";
import { writeCheckpointAtomic, readCheckpoint } from "../src/recovery.mjs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { unlinkSync, writeFileSync } from "node:fs";

test("F4 — recovery.mjs atomic helpers", () => {
  const cpPath = join(tmpdir(), `cp-${randomBytes(4).toString("hex")}.json`);
  const state = { seq: 42 };
  writeCheckpointAtomic(cpPath, state);
  const read = readCheckpoint(cpPath);
  assert.deepEqual(read, state, "Checkpoint should match written state");

  // Corrupt file
  writeFileSync(cpPath, "not json");
  assert.equal(readCheckpoint(cpPath), null, "Should return null on corrupt JSON");

  try {
    unlinkSync(cpPath);
  } catch {}
});

test("F4 — crash-safe recovery (reconcile idempotency)", async (t) => {
  const dbPath = join(tmpdir(), `nightledger-f4-${randomBytes(8).toString("hex")}.db`);
  const feed = generateFeed(42);
  const runId = "run_f4";

  // Split feed at the refund wave. ref_1 is a refund.
  const ref1Index = feed.findIndex((e) => e.businessId === "ref_1");
  const prefix = feed.slice(0, ref1Index);

  await t.test("Simulate crash: prefix, then full feed", () => {
    let store = openStore(dbPath);
    // Process prefix
    reconcile(store, prefix, { runId });
    store.close();

    // "Crash" and reopen
    store = openStore(dbPath);
    const summary = reconcile(store, feed, { runId });

    assert.equal(summary.netMinor, 33784, "Net should be 33784 after recovery");
    assert.equal(summary.postingCount, 8, "8 postings total");

    const ref1Count = store.prepare("SELECT COUNT(*) as count FROM ledger WHERE business_id = 'ref_1'").get().count;
    assert.equal(ref1Count, 1, "Exactly one posting for ref_1 even after restart");
    store.close();
  });

  await t.test("Crash-after-commit: full feed, then full feed again", () => {
    let store = openStore(dbPath);
    const summary1 = reconcile(store, feed, { runId });
    store.close();

    store = openStore(dbPath);
    const summary2 = reconcile(store, feed, { runId });

    assert.deepEqual(summary1, summary2, "Rerun should produce identical summary");
    const totalPostings = store.prepare("SELECT COUNT(*) as count FROM ledger").get().count;
    assert.equal(totalPostings, 8, "No new postings after rerun");
    store.close();
  });

  // Cleanup
  try {
    unlinkSync(dbPath);
    unlinkSync(`${dbPath}-shm`);
    unlinkSync(`${dbPath}-wal`);
  } catch {}
});
