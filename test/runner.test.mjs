import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runShift, readRunStatus, EXIT_PLUGGED, EXIT_CHUNK } from "../src/runner.mjs";
import { renderDashboard, escapeHtml } from "../src/dashboard.mjs";
import { runOmegaCrewCheck } from "../src/omega-crew.mjs";

const tmpRun = () => fs.mkdtempSync(path.join(os.tmpdir(), "nightledger-run-"));
const quiet = () => {};

// Mock Investigator provider: cites the first evidence event it is shown.
const mockProvider = {
  id: "mock",
  async generate(request) {
    const text = request.messages[0].content;
    const cited = text.match(/"eventId":\s*"([^"]+)"/)?.[1];
    return {
      content: "",
      toolCalls: [
        {
          name: "record_investigation",
          arguments: {
            classification: "explained",
            citedEventIds: cited ? [cited] : [],
            suggestedAction: "no posting change; evidence bound",
            explanation: `Explained from cited evidence ${cited}.`,
          },
        },
      ],
    };
  },
};

test("runner: accelerated shift closes with exact totals and packet files", async () => {
  const runDir = tmpRun();
  const result = await runShift({
    runDir,
    runId: "test-close",
    speed: 39000, // 390 simulated minutes in ~0.6s of wall clock
    tickMs: 20,
    provider: mockProvider,
    log: quiet,
  });
  assert.equal(result.status, "finished");
  assert.equal(result.verified, true);
  assert.deepEqual(result.packet.totals, {
    grossPaymentsMinor: 39999,
    feesMinor: 1215,
    refundsMinor: 5000,
    netMinor: 33784,
  });
  for (const file of ["MORNING-REPORT.md", "evidence.csv", "packet.json", "dashboard.html", "run-log.jsonl"]) {
    assert.ok(fs.existsSync(path.join(runDir, file)), `${file} written`);
  }
  const dashboard = fs.readFileSync(path.join(runDir, "dashboard.html"), "utf8");
  assert.match(dashboard, /Simulated feed — synthetic merchant data/);
  assert.match(dashboard, /Refund committed once; worker recovered; close totals unchanged/);
  assert.match(dashboard, /USD 337\.84/);
});

test("runner: pull-the-plug mid-shift, resume keeps totals and records recovery", async () => {
  const runDir = tmpRun();
  const first = await runShift({
    runDir,
    runId: "test-plug",
    speed: 39000,
    tickMs: 20,
    pullThePlugAtMinute: 120,
    log: quiet,
  });
  assert.equal(first.status, "plugged");
  assert.equal(first.exitCode, EXIT_PLUGGED);

  const second = await runShift({
    runDir,
    runId: "test-plug",
    speed: 39000,
    tickMs: 20,
    provider: mockProvider,
    log: quiet,
  });
  assert.equal(second.status, "finished");
  assert.equal(second.packet.totals.netMinor, 33784);
  assert.equal(second.packet.runHistory.recoveries.length, 1);
  assert.match(second.packet.runHistory.recoveries[0].error, /pull-the-plug/);
  const status = readRunStatus(runDir);
  assert.equal(status.finished, true);
  assert.ok(status.logLines > 5);
});

test("runner: bounded chunk exits for watchdog, next chunk resumes", async () => {
  const runDir = tmpRun();
  let clock = Date.now();
  const now = () => clock;
  const sleep = async (ms) => {
    clock += ms;
  };
  const chunk = await runShift({
    runDir,
    runId: "test-chunk",
    speed: 1,
    tickMs: 60_000,
    maxWallMinutes: 13,
    now,
    sleep,
    log: quiet,
  });
  assert.equal(chunk.status, "chunk");
  assert.equal(chunk.exitCode, EXIT_CHUNK);

  clock += 400 * 60_000; // watchdog resumes after the window has elapsed
  const done = await runShift({
    runDir,
    runId: "test-chunk",
    speed: 1,
    tickMs: 60_000,
    now,
    sleep,
    log: quiet,
  });
  assert.equal(done.status, "finished");
  assert.equal(done.packet.totals.netMinor, 33784);
});

test("dashboard escapes exception detail and citations (anti-XSS)", () => {
  const packet = {
    totals: { grossPaymentsMinor: 100, feesMinor: 3, refundsMinor: 0, netMinor: 97 },
    exceptions: [
      {
        id: 1,
        kind: "fee_mismatch",
        business_id: "fee_x",
        amount_minor: 5,
        status: "open",
        detail: '<img src=x onerror="alert(1)">',
        citations: ["evt_<script>"],
      },
    ],
    runHistory: { runId: "x", startedAt: "t", heartbeatAt: "t", recoveries: [] },
  };
  const html = renderDashboard(packet, { events: [] });
  assert.ok(!html.includes("<img src=x"));
  assert.ok(!html.includes("evt_<script>"));
  assert.match(html, /&lt;img/);
  assert.equal(escapeHtml(`a&<>"'`), "a&amp;&lt;&gt;&quot;&#039;");
});

test("omega crew check summarizes a two-agent workflow (mock app)", async () => {
  const packet = {
    totals: { netMinor: 33784 },
    exceptions: [
      { kind: "over_refund", business_id: "ref_3", amount_minor: 1000, status: "open", citations: ["evt_ref_3"] },
    ],
  };
  const crew = await runOmegaCrewCheck(null, packet, {
    createApp: () => ({
      async runWorkflow(_workflow, input) {
        assert.match(input, /evt_ref_3/);
        return {
          status: "succeeded",
          workflowId: "wf-test",
          supersteps: 4,
          checkpoints: [1, 2, 3, 4, 5],
          steps: [
            { nodeId: "investigate", status: "succeeded", output: "EXCEPTION over_refund cited=evt_ref_3 verdict=needs_review" },
            { nodeId: "audit", status: "succeeded", output: "AUDIT ok reason=event id cited" },
          ],
        };
      },
    }),
  });
  assert.equal(crew.status, "succeeded");
  assert.equal(crew.steps.length, 2);
  assert.equal(crew.checkpoints, 5);
});
