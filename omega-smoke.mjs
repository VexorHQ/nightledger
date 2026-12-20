// Minimal unattended Omega proof for NightLedger:
// two agents (Investigator -> Auditor) in one defineWorkflow run,
// served by the custom Gemini provider (x-goog-api-key).
// Run via: ../bin/node-gemini omega-smoke.mjs
import { createOmega, agent, defineWorkflow, agentStep } from "@future-agi/omega-core";
import { geminiProvider } from "./src/gemini-provider.mjs";

const provider = geminiProvider();

const investigator = agent({
  id: "investigator",
  name: "Investigator",
  model: provider.id,
  temperature: 0,
  tools: [],
  instructions:
    "You investigate payment reconciliation exceptions. Reply with exactly one line: " +
    "EXCEPTION <kind> cited=<event ids, comma separated> verdict=<needs_review|explained>. " +
    "Cite only event ids present in the input. Never invent amounts.",
});

const auditor = agent({
  id: "auditor",
  name: "Auditor",
  model: provider.id,
  temperature: 0,
  tools: [],
  instructions:
    "You audit the investigator line you receive. Reply with exactly one line: " +
    "AUDIT <ok|reject> reason=<short reason>. Reject if no event id is cited.",
});

const workflow = defineWorkflow({
  name: "nightledger-smoke",
  steps: [agentStep("investigate", investigator), agentStep("audit", auditor)],
});

const app = createOmega({ providers: [provider], agents: [investigator, auditor] });

const input = JSON.stringify({
  exception: { kind: "refund_without_order", amount_minor: 12500, currency: "USD" },
  events: [
    { event_id: "evt_refund_001", type: "refund", amount_minor: 12500 },
    { event_id: "evt_fee_002", type: "fee", amount_minor: 363 },
  ],
});

const started = Date.now();
const result = await app.runWorkflow(workflow, input);
console.log(
  JSON.stringify(
    {
      status: result.status,
      workflowId: result.workflowId,
      supersteps: result.supersteps,
      steps: result.steps.map((step) => ({
        nodeId: step.nodeId ?? step.id ?? null,
        status: step.status ?? null,
        output:
          typeof step.output === "string" ? step.output.slice(0, 300) : step.output ?? null,
      })),
      checkpoints: result.checkpoints.length,
      output: result.output,
      elapsedMs: Date.now() - started,
    },
    null,
    2,
  ),
);
if (result.status !== "succeeded") process.exitCode = 1;
