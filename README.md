# NightLedger

**Close the books while you sleep.**

NightLedger turns overnight payment exceptions into an evidence-backed morning
close — and survives being unplugged halfway through a refund.

Built for the WeMakeDevs Night Shift hackathon with **Tirion** (builder agent)
and **Omega** by Future AGI (agent workflow runtime), model
`gemini-3-flash-preview`.

## Honest scope

- Merchant data is **synthetic**, generated from a fixed seed. Scheduled feed
  arrival over a 6+ hour window is a **simulation**, labelled as such.
- No bank or payment-provider connection. No real money moves.
- The 6-hour run is an observation window: events arrive in waves, the crew
  processes each wave. It is not 6 hours of computation.

## Core principle

**Money is never touched by an LLM.** Ingestion, validation, matching,
arithmetic, dedup, posting and totals are deterministic services using integer
minor units. The LLM Investigator only explains exceptions from cited
evidence; a claim without a valid event citation stays `needs_review`.

## Status: F1-F5 built and locally tested (15/15)

Not yet proven: the real 6-hour overnight run, the SonarQube quality gate,
and the dashboard. Claims below cover local tests only.

- **F1 Stream:** Deterministic synthetic feed (seed 42) with planted anomalies.
- **F2 Reconciliation:** Deterministic matching, integer minor units, idempotent.
- **F3 Investigation:** Evidence-bound exception investigation. LLM explains
  only from cited events. Auditor gate rejects claims without source citations.
- **F4 Recovery:** Crash-safe via atomic checkpoints (tmp + rename) and single-transaction
  updates (marker + effect + checkpoint). Survives "pull-the-plug" mid-run.
- **F5 Close Packet:** Morning dashboard (Markdown) and Evidence CSV. Independent
  recomputation for verification.

## Rules

- Fee rule: 2.9% of the payment, rounded to the nearest minor unit. Actual
  fee is posted; any difference becomes a `fee_mismatch` exception.
- Partial refunds are allowed while their total does not exceed the payment;
  excess becomes an `over_refund` exception, never a forced posting.
- Payment without a known order: `payment_without_order`, no posting.
- Expected fixture totals: gross 39999, fees 1215, refunds 5000,
  net **33784** minor units.

## Run

```sh
npm install --ignore-scripts
npm test          # node:test, no network, no API key needed
npm run omega-smoke   # needs GOOGLE_API_KEY in env
```

Node >= 22.18.

## Tools used

Tirion (built the code), Omega `@future-agi/omega-*` 1.7.0 (agent runtime),
Gemini `gemini-3-flash-preview`, Node.js built-in SQLite + test runner.
SonarQube Cloud quality gate: planned, not yet run. Design discussion assisted by
JarvisAI; PRDs in `docs/`.

## License

MIT
