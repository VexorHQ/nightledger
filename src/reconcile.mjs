// src/reconcile.mjs
// F2 — deterministic reconciliation

export function reconcile(
  store,
  events,
  { runId, finalize = true, seqOffset = 0, allFeedEvents = events } = {},
) {
  const baseDate = new Date("2026-12-20T00:00:00Z");

  // Sort events by arrival order
  const sortedEvents = [...events].sort((a, b) => {
    if (a.arrivalOffsetMinutes !== b.arrivalOffsetMinutes) {
      return a.arrivalOffsetMinutes - b.arrivalOffsetMinutes;
    }
    return a.eventId.localeCompare(b.eventId);
  });

  const now = new Date().toISOString();

  // Ingest events and process one by one in transactions
  for (let i = 0; i < sortedEvents.length; i++) {
    const event = sortedEvents[i];
    const arrivalSeq = seqOffset + i + 1;

    const tx = store.prepare("BEGIN TRANSACTION");
    const commit = store.prepare("COMMIT");
    const rollback = store.prepare("ROLLBACK");

    tx.run();
    try {
      // 1. Ingest event if not exists
      const existingEvent = store
        .prepare("SELECT 1 FROM events WHERE provider = ? AND event_id = ?")
        .get(event.provider, event.eventId);

      if (existingEvent) {
        rollback.run();
        continue;
      }

      store
        .prepare(
          "INSERT INTO events (provider, event_id, arrival_seq, business_ts, type, payload_json, provenance) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          event.provider,
          event.eventId,
          arrivalSeq,
          event.businessTs,
          event.type,
          JSON.stringify(event),
          event.provenance,
        );

      // 2. Process rules
      processEvent(store, event, { runId, now, baseDate, allFeedEvents });

      // 3. Update checkpoint
      store
        .prepare(
          "INSERT OR REPLACE INTO checkpoints (run_id, feed_cursor_arrival_seq, updated_at) VALUES (?, ?, ?)",
        )
        .run(runId, arrivalSeq, now);

      commit.run();
    } catch (err) {
      rollback.run();
      throw err;
    }
  }

  // Final check for unpaid orders. Skipped during incremental waves so an
  // order whose payment simply has not arrived yet is not flagged early.
  if (finalize) processUnpaidOrders(store, now);

  return computeSummary(store);
}

function processEvent(store, event, { runId, now, baseDate, allFeedEvents }) {
  const businessOffsetMinutes = (new Date(event.businessTs) - baseDate) / 60000;
  if (event.arrivalOffsetMinutes - businessOffsetMinutes > 180) {
    store
      .prepare(
        "INSERT OR IGNORE INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "late_arrival",
        event.businessId,
        0,
        "open",
        `Event arrived ${Math.round(event.arrivalOffsetMinutes - businessOffsetMinutes)} minutes after business time`,
        JSON.stringify([event.eventId]),
        now,
      );
  }

  if (event.type === "order") {
    // Record only, no ledger posting
    return;
  }

  if (event.type === "payment") {
    // payment: if its order exists in events already ingested OR anywhere in the feed batch
    const orderExistsInStore = store
      .prepare("SELECT 1 FROM events WHERE type = 'order' AND json_extract(payload_json, '$.businessId') = ?")
      .get(event.orderId);
    const orderExistsInFeed = allFeedEvents.find((e) => e.type === "order" && e.businessId === event.orderId);

    if (orderExistsInStore || orderExistsInFeed) {
      store
        .prepare(
          "INSERT OR IGNORE INTO ledger (business_id, kind, amount_minor, order_id, payment_id, event_ref, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(event.businessId, "payment", event.amountMinor, event.orderId, null, event.eventId, now);
    } else {
      store
        .prepare(
          "INSERT OR IGNORE INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          "payment_without_order",
          event.businessId,
          event.amountMinor,
          "open",
          `Payment ${event.businessId} for unknown order ${event.orderId}`,
          JSON.stringify([event.eventId]),
          now,
        );
    }
    return;
  }

  if (event.type === "fee") {
    const payment = store
      .prepare("SELECT amount_minor FROM ledger WHERE kind = 'payment' AND business_id = ?")
      .get(event.paymentId);

    if (payment) {
      const expected = Math.round(payment.amount_minor * 0.029);
      const actual = event.amountMinor;

      store
        .prepare(
          "INSERT OR IGNORE INTO ledger (business_id, kind, amount_minor, order_id, payment_id, event_ref, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(event.businessId, "fee", -actual, null, event.paymentId, event.eventId, now);

      if (actual !== expected) {
        store
          .prepare(
            "INSERT OR IGNORE INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .run(
            "fee_mismatch",
            event.businessId,
            actual - expected,
            "open",
            `Actual fee ${actual} != expected ${expected}`,
            JSON.stringify([event.eventId]),
            now,
          );
      }
    }
    return;
  }

  if (event.type === "refund") {
    // Check if businessId already posted
    const alreadyPosted = store.prepare("SELECT 1 FROM ledger WHERE business_id = ?").get(event.businessId);
    if (alreadyPosted) {
      // Duplicate delivery
      store
        .prepare(
          "INSERT OR IGNORE INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        )
        .run(
          "duplicate_delivery",
          event.businessId,
          0,
          "open",
          `Duplicate delivery for refund ${event.businessId}`,
          JSON.stringify([event.eventId]),
          now,
        );
      // We also need to add the citation to the existing exception if it exists?
      // "Every exception citations_json must cite the source eventId(s)."
      // Let's update the citation.
      const exc = store
        .prepare("SELECT id, citations_json FROM exceptions WHERE kind = 'duplicate_delivery' AND business_id = ?")
        .get(event.businessId);
      if (exc) {
        const citations = JSON.parse(exc.citations_json);
        if (!citations.includes(event.eventId)) {
          citations.push(event.eventId);
          store
            .prepare("UPDATE exceptions SET citations_json = ? WHERE id = ?")
            .run(JSON.stringify(citations), exc.id);
        }
      }
      return;
    }

    const payment = store
      .prepare("SELECT amount_minor FROM ledger WHERE kind = 'payment' AND business_id = ?")
      .get(event.paymentId);

    if (payment) {
      const priorRefunds = store
        .prepare("SELECT SUM(amount_minor) as total FROM ledger WHERE kind = 'refund' AND payment_id = ?")
        .get(event.paymentId).total || 0;
      // Note: ledger stores refund amounts as negative. SUM will be negative.
      const absPriorRefunds = Math.abs(priorRefunds);

      if (absPriorRefunds + event.amountMinor > payment.amount_minor) {
        store
          .prepare(
            "INSERT OR IGNORE INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .run(
            "over_refund",
            event.businessId,
            absPriorRefunds + event.amountMinor - payment.amount_minor,
            "open",
            `Refund ${event.amountMinor} exceeds payment remaining ${payment.amount_minor - absPriorRefunds}`,
            JSON.stringify([event.eventId]),
            now,
          );
      } else {
        store
          .prepare(
            "INSERT OR IGNORE INTO ledger (business_id, kind, amount_minor, order_id, payment_id, event_ref, posted_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
          )
          .run(event.businessId, "refund", -event.amountMinor, null, event.paymentId, event.eventId, now);
      }
    }
  }
}

function processUnpaidOrders(store, now) {
  const unpaidOrders = store
    .prepare(
      `
    SELECT e.event_id, e.payload_json
    FROM events e
    WHERE e.type = 'order'
    AND NOT EXISTS (
      SELECT 1 FROM ledger l WHERE l.kind = 'payment' AND l.order_id = json_extract(e.payload_json, '$.businessId')
    )
  `,
    )
    .all();

  for (const ord of unpaidOrders) {
    const payload = JSON.parse(ord.payload_json);
    store
      .prepare(
        "INSERT OR IGNORE INTO exceptions (kind, business_id, amount_minor, status, detail, citations_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .run(
        "unpaid_order",
        payload.businessId,
        payload.amountMinor,
        "open",
        `Order ${payload.businessId} has no payment`,
        JSON.stringify([ord.event_id]),
        now,
      );
  }
}

function computeSummary(store) {
  const ledger = store.prepare("SELECT kind, amount_minor FROM ledger").all();

  let grossPaymentsMinor = 0;
  let feesMinor = 0;
  let refundsMinor = 0;

  for (const entry of ledger) {
    if (entry.kind === "payment") {
      grossPaymentsMinor += entry.amount_minor;
    } else if (entry.kind === "fee") {
      feesMinor += Math.abs(entry.amount_minor);
    } else if (entry.kind === "refund") {
      refundsMinor += Math.abs(entry.amount_minor);
    }
  }

  const netMinor = grossPaymentsMinor - feesMinor - refundsMinor;

  const exceptions = store
    .prepare("SELECT kind, business_id, amount_minor, status, citations_json as citations FROM exceptions")
    .all()
    .map((e) => ({
      ...e,
      citations: JSON.parse(e.citations),
    }));

  return {
    grossPaymentsMinor,
    feesMinor,
    refundsMinor,
    netMinor,
    postingCount: ledger.length,
    exceptions,
  };
}
