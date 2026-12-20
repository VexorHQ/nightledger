// test/f3-investigate.test.mjs
import test from "node:test";
import assert from "node:assert";
import { openStore } from "../src/store.mjs";
import { investigateExceptions } from "../src/investigate.mjs";

test("F3 — investigateExceptions", async (t) => {
  const store = openStore(":memory:");
  const now = new Date().toISOString();

  // Setup: one open exception with valid event
  store.prepare("INSERT INTO events (provider, event_id, payload_json) VALUES (?, ?, ?)").run(
    "prov1",
    "ev1",
    JSON.stringify({ eventId: "ev1", businessId: "bus1", type: "order" })
  );

  store.prepare("INSERT INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run("unpaid_order", "bus1", 1000, "open", "Order bus1 has no payment", JSON.stringify(["ev1"]), now);

  await t.test("valid citation -> explained", async () => {
    const fakeProvider = {
      generate: async () => ({
        toolCalls: [{
          name: "record_investigation",
          arguments: {
            classification: "valid_unpaid",
            citedEventIds: ["ev1"],
            suggestedAction: "wait",
            explanation: "Verified unpaid order"
          }
        }]
      })
    };

    const result = await investigateExceptions(store, fakeProvider);
    assert.strictEqual(result.investigated, 1);
    assert.strictEqual(result.explained, 1);
    assert.strictEqual(result.callsUsed, 1);

    const updated = store.prepare("SELECT * FROM exceptions WHERE business_id = 'bus1'").get();
    assert.strictEqual(updated.status, "open");
    assert.strictEqual(updated.detail, "Verified unpaid order");
    assert.strictEqual(JSON.parse(updated.citations_json)[0], "ev1");
  });

  await t.test("fabricated citation -> needs_review", async () => {
    // Reset status
    store.prepare("UPDATE exceptions SET status = 'open', detail = 'original' WHERE business_id = 'bus1'").run();
    
    const fakeProvider = {
      generate: async () => ({
        toolCalls: [{
          name: "record_investigation",
          arguments: {
            classification: "valid_unpaid",
            citedEventIds: ["ev_fake"],
            suggestedAction: "wait",
            explanation: "Lies"
          }
        }]
      })
    };

    const result = await investigateExceptions(store, fakeProvider);
    assert.strictEqual(result.needsReview, 1);
    
    const updated = store.prepare("SELECT * FROM exceptions WHERE business_id = 'bus1'").get();
    assert.strictEqual(updated.status, "needs_review");
    assert.match(updated.detail, /Auditor gate failed/);
  });

  await t.test("provider throws -> needs_review", async () => {
    store.prepare("UPDATE exceptions SET status = 'open', detail = 'original' WHERE business_id = 'bus1'").run();
    
    const fakeProvider = {
      generate: async () => { throw new Error("API Failure"); }
    };

    const result = await investigateExceptions(store, fakeProvider);
    assert.strictEqual(result.needsReview, 1);
    
    const updated = store.prepare("SELECT * FROM exceptions WHERE business_id = 'bus1'").get();
    assert.strictEqual(updated.status, "needs_review");
    assert.match(updated.detail, /Investigation failed: API Failure/);
  });

  await t.test("maxCalls respected", async () => {
    // Add two more
    store.prepare("INSERT INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run("unpaid_order", "bus2", 1000, "open", "detail", JSON.stringify(["ev1"]), now);
    store.prepare("INSERT INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run("unpaid_order", "bus3", 1000, "open", "detail", JSON.stringify(["ev1"]), now);
    
    store.prepare("UPDATE exceptions SET status = 'open'").run();

    const fakeProvider = {
      generate: async () => ({
        toolCalls: [{
          name: "record_investigation",
          arguments: {
            classification: "ok",
            citedEventIds: ["ev1"],
            suggestedAction: "ok",
            explanation: "ok"
          }
        }]
      })
    };

    const result = await investigateExceptions(store, fakeProvider, { maxCalls: 2 });
    assert.strictEqual(result.investigated, 2);
  });
});
