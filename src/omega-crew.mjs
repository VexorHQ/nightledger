// Omega crew check: one defineWorkflow run with two agents
// (Investigator -> Auditor) over the night's exception list. This is the
// Omega evidence in the run log; per-exception explanation uses
// investigateExceptions with its deterministic auditor gate, so total model
// calls stay inside the reserved quota (crew 2 + one per exception).

export async function runOmegaCrewCheck(provider, packet, { createApp } = {}) {
  const summary = packet.exceptions.map((e) => ({
    kind: e.kind,
    business_id: e.business_id,
    amount_minor: e.amount_minor,
    status: e.status,
    citations: e.citations,
  }));
  const input = JSON.stringify({ exceptions: summary, totals: packet.totals });

  if (createApp) {
    // Test seam: a fake Omega app with the same runWorkflow shape.
    const result = await createApp().runWorkflow(null, input);
    return summarize(result);
  }

  const { createOmega, agent, defineWorkflow, agentStep } = await import(
    "@future-agi/omega-core"
  );
  const investigator = agent({
    id: "investigator",
    name: "Investigator",
    model: provider.id,
    temperature: 0,
    tools: [],
    instructions:
      "You investigate payment reconciliation exceptions from a synthetic feed. " +
      "Reply with one line per exception: EXCEPTION <kind> cited=<event ids> verdict=<needs_review|explained>. " +
      "Cite only event ids present in the input. Never invent amounts.",
  });
  const auditor = agent({
    id: "auditor",
    name: "Auditor",
    model: provider.id,
    temperature: 0,
    tools: [],
    instructions:
      "You audit the investigator lines you receive. Reply with exactly one line: " +
      "AUDIT <ok|reject> reason=<short reason>. Reject if any line cites no event id.",
  });
  const workflow = defineWorkflow({
    name: "nightledger-crew",
    steps: [agentStep("investigate", investigator), agentStep("audit", auditor)],
  });
  const app = createOmega({ providers: [provider], agents: [investigator, auditor] });
  const result = await app.runWorkflow(workflow, input);
  return summarize(result);
}

function summarize(result) {
  return {
    status: result.status,
    workflowId: result.workflowId ?? null,
    supersteps: result.supersteps ?? null,
    checkpoints: Array.isArray(result.checkpoints) ? result.checkpoints.length : null,
    steps: (result.steps || []).map((step) => ({
      nodeId: step.nodeId ?? step.id ?? null,
      status: step.status ?? null,
      output: typeof step.output === "string" ? step.output.slice(0, 500) : null,
    })),
  };
}
