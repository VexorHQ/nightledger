// test/f5-close.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { openStore } from "../src/store.mjs";
import { reconcile } from "../src/reconcile.mjs";
import { generateFeed } from "../src/feed.mjs";
import { buildClosePacket, renderClosePacketMarkdown, renderEvidenceCsv, verifyPacket } from "../src/close-packet.mjs";

test("F5 — morning close packet", () => {
  const store = openStore(":memory:");
  const feed = generateFeed(42);
  const runId = "run_f5";

  // Setup store
  store.prepare("INSERT INTO runs (run_id, started_at) VALUES (?, ?)").run(runId, new Date().toISOString());
  reconcile(store, feed, { runId });

  const packet = buildClosePacket(store, { runId });

  assert.equal(packet.totals.grossPaymentsMinor, 39999, "Gross payments should be 39999");
  assert.equal(packet.totals.feesMinor, 1215, "Fees should be 1215");
  assert.equal(packet.totals.refundsMinor, 5000, "Refunds should be 5000");
  assert.equal(packet.totals.netMinor, 33784, "Net should be 33784");

  const md = renderClosePacketMarkdown(packet);
  assert.match(md, /Unresolved Exceptions: \*\*6\*\*/, "Unresolved count should be 6");
  assert.match(md, /# Morning Close Packet \(simulasi\)/);

  const csv = renderEvidenceCsv(packet);
  assert.match(csv, /exception_id,kind,business_id,amount_minor,status,eventId/);
  // We expect at least 6 exceptions, each with at least one citation.
  assert.ok(csv.split("\n").length >= 7, "CSV should have header + at least 6 rows");

  assert.equal(verifyPacket(store, packet), true, "Valid packet should verify");

  const tampered = JSON.parse(JSON.stringify(packet));
  tampered.totals.netMinor = 0;
  assert.equal(verifyPacket(store, tampered), false, "Tampered packet should fail verification");
});
