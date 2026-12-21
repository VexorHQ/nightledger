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

## Status: overnight run completed (night-1)

- Tests: 20/20 (`npm test`, mock, no network).
- Real unattended run `night-1`: 2026-12-21 18:57 WIB to 2026-12-22
  01:28 WIB (6 h 31 min wall-clock, 390-minute simulated feed window).
  Evidence in [`runs/night-1/`](runs/night-1/): `run-log.jsonl`
  (699 timestamped lines), `MORNING-REPORT.md`, `packet.json`,
  `evidence.csv`, `dashboard.html`.
- Totals verified by independent recomputation: gross 39999, fees 1215,
  refunds 5000, **net 33784** minor units.
- Planned pull-the-plug at minute 180: process stopped, resumed from
  checkpoint, original wall-clock start preserved, totals unchanged.
- Honest weaknesses: 5 exceptions stayed `needs_review` (the model
  provider returned no structured investigation record), 1 open
  `late_arrival`, and the closing Omega crew check is recorded
  `failed` (2/2 steps) in the run log. Nothing was retried or edited
  to hide this.
- SonarQube Cloud: https://sonarcloud.io/project/overview?id=VexorHQ_nightledger
  (quality gate PASSING on main, 0 bugs/vulnerabilities/code smells).

- **F1 Stream:** Deterministic synthetic feed (seed 42) with planted anomalies.
- **F2 Reconciliation:** Deterministic matching, integer minor units, idempotent.
- **F3 Investigation:** Evidence-bound exception investigation. LLM explains
  only from cited events. Auditor gate rejects claims without source citations.
- **F4 Recovery:** Crash-safe via atomic checkpoints (tmp + rename) and single-transaction
  updates (marker + effect + checkpoint). Survives "pull-the-plug" mid-run.
- **F5 Close Packet:** Morning report (Markdown), Evidence CSV, packet JSON,
  and a static morning-close dashboard (`dashboard.html`, verdict first,
  evidence drawer per exception, simulation label permanent). Independent
  recomputation for verification.
- **Runner + watchdog:** `src/runner.mjs` runs the shift in waves across the
  observation window with heartbeat, atomic checkpoint, planned
  pull-the-plug, and resume that preserves the original wall-clock start.
  A watchdog cron resumes bounded chunks (`scripts/watchdog.sh`), so a VM
  replacement mid-shift loses nothing but a heartbeat. Closing phase:
  Investigator (one model call per exception, capped) plus one Omega
  two-agent crew check (Investigator → Auditor).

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
npm test              # node:test, no network, no API key needed
npm run plug-test     # accelerated shift: crash mid-run, resume, totals hold
node src/cli.mjs seed
node src/cli.mjs run --run night-1            # honest wall-clock shift
node src/cli.mjs status --run night-1
node src/cli.mjs verify --run night-1
npm run omega-smoke   # needs GOOGLE_API_KEY in env
```

Overnight run: a watchdog cron invokes `scripts/watchdog.sh` every
15 minutes; each invocation resumes one bounded chunk from the checkpoint
in `runs/<run-id>/`. The run log (`run-log.jsonl`) is timestamped
wall-clock from first start to morning close.

Node >= 22.18.

## Tools used

Tirion (built the code), Omega `@future-agi/omega-*` 1.7.0 (agent runtime),
Gemini `gemini-3-flash-preview`, Node.js built-in SQLite + test runner.
SonarQube Cloud: https://sonarcloud.io/project/overview?id=VexorHQ_nightledger
Design discussion assisted by
JarvisAI; PRDs in `docs/`.

## License

MIT
