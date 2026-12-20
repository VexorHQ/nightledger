// test/f1f2.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { generateFeed, FEED_WINDOW_MINUTES } from "../src/feed.mjs";
import { openStore } from "../src/store.mjs";
import { reconcile } from "../src/reconcile.mjs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes } from "node:crypto";
import { unlinkSync } from "node:fs";

test("feed is deterministic and satisfies requirements", () => {
  const feed1 = generateFeed(42);
  const feed2 = generateFeed(42);
  const feed3 = generateFeed(123);

  assert.deepEqual(feed1, feed2, "Feed should be identical for same seed");
  assert.notDeepEqual(feed1, feed3, "Feed should differ for different seeds (jitter)");

  // Amounts and business IDs should be identical across seeds
  const getIdentity = (f) => f.map((e) => ({ bId: e.businessId, amt: e.amountMinor, type: e.type }));
  assert.deepEqual(getIdentity(feed1), getIdentity(feed3), "Business IDs and amounts must be stable");

  assert.ok(FEED_WINDOW_MINUTES >= 360, "Window should be at least 360m");

  const ref1s = feed1.filter((e) => e.businessId === "ref_1");
  assert.equal(ref1s.length, 2, "Duplicate refund delivery must be present");
  assert.notEqual(ref1s[0].eventId, ref1s[1].eventId, "Duplicate delivery must have different event IDs");

  const lateFee = feed1.find((e) => e.businessId === "fee_2");
  assert.ok(lateFee.arrivalOffsetMinutes >= 300, "fee_2 must be a late arrival");
});

test("reconciliation matches expected totals and is idempotent", () => {
  const dbPath = join(tmpdir(), `nightledger-${randomBytes(8).toString("hex")}.db`);
  const store = openStore(dbPath);
  const feed = generateFeed(42);
  const runId = "run_1";

  try {
    const summary = reconcile(store, feed, { runId });

    assert.equal(summary.grossPaymentsMinor, 39999, "Gross payments should be 39999");
    assert.equal(summary.feesMinor, 1215, "Fees should be 1215");
    assert.equal(summary.refundsMinor, 5000, "Refunds should be 5000");
    assert.equal(summary.netMinor, 33784, "Net should be 33784");
    assert.equal(summary.postingCount, 8, "8 postings: 3 payments, 3 fees, 2 refunds");

    // Exceptions check
    const kinds = summary.exceptions.map((e) => e.kind);
    assert.ok(kinds.includes("fee_mismatch"), "Missing fee_mismatch");
    assert.ok(kinds.includes("payment_without_order"), "Missing payment_without_order");
    assert.ok(kinds.includes("duplicate_delivery"), "Missing duplicate_delivery");
    assert.ok(kinds.includes("over_refund"), "Missing over_refund");
    assert.ok(kinds.includes("unpaid_order"), "Missing unpaid_order");
    assert.ok(kinds.includes("late_arrival"), "Missing late_arrival");

    const feeMismatch = summary.exceptions.find((e) => e.kind === "fee_mismatch");
    assert.equal(feeMismatch.amount_minor, 55, "fee_mismatch amount should be 55");

    const unpaidOrder = summary.exceptions.find((e) => e.kind === "unpaid_order" && e.business_id === "ord_4");
    assert.equal(unpaidOrder.amount_minor, 12000, "unpaid_order ord_4 amount should be 12000");

    const payWithoutOrder = summary.exceptions.find((e) => e.kind === "payment_without_order");
    assert.equal(payWithoutOrder.amount_minor, 7777, "payment_without_order amount should be 7777");

    // Idempotency check
    const summary2 = reconcile(store, feed, { runId: "run_2" });
    assert.deepEqual(summary, summary2, "Rerun should return identical summary");

    const ledgerCount = store.prepare("SELECT COUNT(*) as count FROM ledger").get().count;
    assert.equal(ledgerCount, 8, "Ledger count should remain unchanged after rerun");

    const ref1Count = store.prepare("SELECT COUNT(*) as count FROM ledger WHERE business_id = 'ref_1'").get().count;
    assert.equal(ref1Count, 1, "Exactly one posting for ref_1");

  } finally {
    store.close();
    try {
      unlinkSync(dbPath);
      unlinkSync(`${dbPath}-shm`);
      unlinkSync(`${dbPath}-wal`);
    } catch {}
  }
});

test("all amounts are integers", () => {
  const feed = generateFeed(99);
  for (const event of feed) {
    assert.ok(Number.isInteger(event.amountMinor), `Amount ${event.amountMinor} in event ${event.eventId} is not an integer`);
  }
});
