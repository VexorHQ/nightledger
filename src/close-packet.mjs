// src/close-packet.mjs
// F5 — morning close packet

export function buildClosePacket(store, { runId }) {
  const ledger = store.prepare("SELECT kind, amount_minor FROM ledger").all();
  const exceptions = store.prepare("SELECT * FROM exceptions").all();
  const run = store.prepare("SELECT * FROM runs WHERE run_id = ?").get(runId);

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

  return {
    totals: {
      grossPaymentsMinor,
      feesMinor,
      refundsMinor,
      netMinor,
    },
    exceptions: exceptions.map((e) => ({
      ...e,
      citations: JSON.parse(e.citations_json),
    })),
    runHistory: run
      ? {
          runId: run.run_id,
          startedAt: run.started_at,
          heartbeatAt: run.heartbeat_at,
          recoveries: run.recoveries_json ? JSON.parse(run.recoveries_json) : [],
        }
      : null,
  };
}

export function renderClosePacketMarkdown(packet) {
  const { totals, exceptions, runHistory } = packet;
  const openExceptions = exceptions.filter((e) => e.status === "open");
  const needsReviewExceptions = exceptions.filter((e) => e.status === "needs_review");

  let md = `# Morning Close Packet (simulasi)\n\n`;

  md += `## Totals\n`;
  md += `- Gross Payments: ${totals.grossPaymentsMinor}\n`;
  md += `- Fees: ${totals.feesMinor}\n`;
  md += `- Refunds: ${totals.refundsMinor}\n`;
  md += `- **Net: ${totals.netMinor}**\n\n`;

  md += `## Reconciliation Status\n`;
  md += `- Unresolved Exceptions: **${openExceptions.length + needsReviewExceptions.length}**\n\n`;

  md += `### Open Exceptions (${openExceptions.length})\n`;
  for (const e of openExceptions) {
    md += `- [${e.kind}] ${escape(e.detail)} (Evidence: ${e.citations.join(", ")})\n`;
  }

  md += `\n### Needs Review / Belum Terbukti (${needsReviewExceptions.length})\n`;
  for (const e of needsReviewExceptions) {
    md += `- [${e.kind}] ${escape(e.detail)}\n`;
  }

  md += `\n## Run & Recovery History\n`;
  if (runHistory) {
    md += `- Run ID: ${runHistory.runId}\n`;
    md += `- Started: ${runHistory.startedAt}\n`;
    md += `- Last Heartbeat: ${runHistory.heartbeatAt || "N/A"}\n`;
    md += `- Recoveries: ${runHistory.recoveries.length}\n`;
  }

  return md;
}

export function renderEvidenceCsv(packet) {
  let csv = "exception_id,kind,business_id,amount_minor,status,eventId\n";
  for (const e of packet.exceptions) {
    for (const eventId of e.citations) {
      csv += `${e.id},${e.kind},${e.business_id},${e.amount_minor},${e.status},${eventId}\n`;
    }
  }
  return csv;
}

export function verifyPacket(store, packet) {
  const fresh = buildClosePacket(store, { runId: packet.runHistory?.runId });

  const totalsMatch =
    fresh.totals.grossPaymentsMinor === packet.totals.grossPaymentsMinor &&
    fresh.totals.feesMinor === packet.totals.feesMinor &&
    fresh.totals.refundsMinor === packet.totals.refundsMinor &&
    fresh.totals.netMinor === packet.totals.netMinor;

  const countMatch = fresh.exceptions.length === packet.exceptions.length;

  return totalsMatch && countMatch;
}

function escape(text) {
  if (!text) return "";
  return text.replace(/[&<>"']/g, (m) => {
    return {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    }[m];
  });
}
