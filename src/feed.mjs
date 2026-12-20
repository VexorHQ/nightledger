// src/feed.mjs
// F1 — scheduled synthetic event stream

export const FEED_WINDOW_MINUTES = 390;

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function generateFeed(seed = 42) {
  const random = mulberry32(seed);

  const baseDate = new Date("2026-12-20T00:00:00Z");

  const events = [
    // Orders
    {
      eventId: "evt_ord_1",
      businessId: "ord_1",
      type: "order",
      amountMinor: 10000,
      businessTs: new Date(baseDate.getTime() + 0 * 60000).toISOString(),
      baseOffset: 10,
    },
    {
      eventId: "evt_ord_2",
      businessId: "ord_2",
      type: "order",
      amountMinor: 25000,
      businessTs: new Date(baseDate.getTime() + 5 * 60000).toISOString(),
      baseOffset: 15,
    },
    {
      eventId: "evt_ord_3",
      businessId: "ord_3",
      type: "order",
      amountMinor: 4999,
      businessTs: new Date(baseDate.getTime() + 10 * 60000).toISOString(),
      baseOffset: 20,
    },
    {
      eventId: "evt_ord_4",
      businessId: "ord_4",
      type: "order",
      amountMinor: 12000,
      businessTs: new Date(baseDate.getTime() + 15 * 60000).toISOString(),
      baseOffset: 25,
    },

    // Payments
    {
      eventId: "evt_pay_1",
      businessId: "pay_1",
      orderId: "ord_1",
      type: "payment",
      amountMinor: 10000,
      businessTs: new Date(baseDate.getTime() + 30 * 60000).toISOString(),
      baseOffset: 40,
    },
    {
      eventId: "evt_pay_2",
      businessId: "pay_2",
      orderId: "ord_2",
      type: "payment",
      amountMinor: 25000,
      businessTs: new Date(baseDate.getTime() + 35 * 60000).toISOString(),
      baseOffset: 45,
    },
    {
      eventId: "evt_pay_3",
      businessId: "pay_3",
      orderId: "ord_3",
      type: "payment",
      amountMinor: 4999,
      businessTs: new Date(baseDate.getTime() + 40 * 60000).toISOString(),
      baseOffset: 50,
    },
    {
      eventId: "evt_pay_4",
      businessId: "pay_4",
      orderId: "ord_missing",
      type: "payment",
      amountMinor: 7777,
      businessTs: new Date(baseDate.getTime() + 45 * 60000).toISOString(),
      baseOffset: 55,
    },

    // Fees
    {
      eventId: "evt_fee_1",
      businessId: "fee_1",
      paymentId: "pay_1",
      type: "fee",
      amountMinor: 290,
      businessTs: new Date(baseDate.getTime() + 60 * 60000).toISOString(),
      baseOffset: 70,
    },
    {
      eventId: "evt_fee_2",
      businessId: "fee_2",
      paymentId: "pay_2",
      type: "fee",
      amountMinor: 725,
      businessTs: new Date(baseDate.getTime() + 65 * 60000).toISOString(),
      baseOffset: 368, // LATE ARRIVAL, final wave past the 6h mark
    },
    {
      eventId: "evt_fee_3",
      businessId: "fee_3",
      paymentId: "pay_3",
      type: "fee",
      amountMinor: 200, // Mismatch: 2.9% of 4999 = 144.971 -> 145. Difference 55.
      businessTs: new Date(baseDate.getTime() + 70 * 60000).toISOString(),
      baseOffset: 80,
    },

    // Refunds
    {
      eventId: "evt_ref_1_a",
      businessId: "ref_1",
      paymentId: "pay_1",
      type: "refund",
      amountMinor: 3000,
      businessTs: new Date(baseDate.getTime() + 90 * 60000).toISOString(),
      baseOffset: 100,
    },
    {
      eventId: "evt_ref_1_b", // DUPLICATE DELIVERY of ref_1
      businessId: "ref_1",
      paymentId: "pay_1",
      type: "refund",
      amountMinor: 3000,
      businessTs: new Date(baseDate.getTime() + 90 * 60000).toISOString(),
      baseOffset: 105,
    },
    {
      eventId: "evt_ref_2",
      businessId: "ref_2",
      paymentId: "pay_1",
      type: "refund",
      amountMinor: 2000,
      businessTs: new Date(baseDate.getTime() + 120 * 60000).toISOString(),
      baseOffset: 130,
    },
    {
      eventId: "evt_ref_3",
      businessId: "ref_3",
      paymentId: "pay_2",
      type: "refund",
      amountMinor: 26000, // OVER-REFUND (payment 25000)
      businessTs: new Date(baseDate.getTime() + 150 * 60000).toISOString(),
      baseOffset: 245,
    },
  ];

  return events
    .map((e) => {
      const { baseOffset, ...rest } = e;
      // Jitter 0..5 minutes
      const jitter = random() * 5;
      return {
        ...rest,
        provider: "synthetic-provider",
        currency: "USD",
        arrivalOffsetMinutes: Math.min(FEED_WINDOW_MINUTES, baseOffset + jitter),
        provenance: "synthetic-simulation",
      };
    })
    .sort((a, b) => a.arrivalOffsetMinutes - b.arrivalOffsetMinutes || a.eventId.localeCompare(b.eventId));
}
