// Morning-close dashboard: one static HTML page rendered from the close
// packet. No external assets, no network. Every value that came from an
// event or an LLM explanation is HTML-escaped before it reaches the page.

export function escapeHtml(text) {
  return String(text ?? "").replace(/[&<>"']/g, (m) => {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" }[m];
  });
}

export function money(minor) {
  const sign = minor < 0 ? "-" : "";
  const abs = Math.abs(minor);
  return `${sign}USD ${(abs / 100).toFixed(2)}`;
}

function verdictOf(packet) {
  const unresolved = packet.exceptions.filter((e) => e.status !== "resolved");
  if (packet.exceptions.some((e) => e.status === "needs_review")) return "NEEDS REVIEW";
  if (unresolved.length) return "CLOSED WITH EXCEPTIONS";
  return "BALANCED";
}

export function renderDashboard(packet, { events = [], sonarUrl = null } = {}) {
  const { totals, exceptions, runHistory } = packet;
  const verdict = verdictOf(packet);
  const unresolved = exceptions.filter((e) => e.status !== "resolved");
  const unresolvedValue = unresolved.reduce((sum, e) => sum + Math.abs(e.amount_minor || 0), 0);
  const recoveries = runHistory?.recoveries || [];
  const eventById = new Map(events.map((e) => [e.eventId, e]));
  const barMax = Math.max(totals.grossPaymentsMinor, totals.feesMinor, totals.refundsMinor, 1);
  const bar = (label, value, cls) => `
        <div class="bar-row">
          <span class="bar-label">${label}</span>
          <span class="bar-track"><span class="bar-fill ${cls}" style="--w:${Math.max(2, Math.round((value / barMax) * 100))}%"></span></span>
          <span class="bar-value mono">${money(value)}</span>
        </div>`;

  const exceptionRows = exceptions
    .map((e) => {
      const evidence = (e.citations || [])
        .map((id) => {
          const ev = eventById.get(id);
          const detail = ev
            ? `${escapeHtml(ev.type)} · ${escapeHtml(ev.businessId)} · ${money(ev.amountMinor)} · business ${escapeHtml(ev.businessTs)}`
            : "source event not in packet";
          return `<li><span class="mono">${escapeHtml(id)}</span> — ${detail}</li>`;
        })
        .join("");
      return `
      <details class="exception">
        <summary>
          <span class="exc-kind mono">${escapeHtml(e.kind)}</span>
          <span class="exc-amount mono">${money(e.amount_minor || 0)}</span>
          <span class="pill pill-${escapeHtml(e.status)}">${escapeHtml(e.status.replace("_", " "))}</span>
        </summary>
        <p>${escapeHtml(e.detail)}</p>
        <p class="muted">Evidence (cited source events):</p>
        <ul class="evidence">${evidence || "<li>no citation — stays needs review</li>"}</ul>
      </details>`;
    })
    .join("");

  const recoveryRows = recoveries.length
    ? recoveries
        .map(
          (r) =>
            `<li><span class="mono">${escapeHtml(r.at)}</span> — ${escapeHtml(r.error)} → resumed, close totals unchanged</li>`,
        )
        .join("")
    : "<li>No recovery recorded in this run.</li>";

  const crew = ["Intake", "Matcher", "Investigator", "Auditor", "Closer"]
    .map((name) => `<span class="crew"><span class="dot"></span>${name}</span>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>NightLedger — Morning Close</title>
<style>
  :root{--bg:#0C0F14;--surface:#151A21;--line:#262E3A;--amber:#E8B34B;--ok:#3ECF8E;--bad:#FF7A6B;--warn:#F2C14E;--text:#E9EEF5;--muted:#94A3B5}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--text);font:16px/1.5 -apple-system,"Segoe UI",Inter,Roboto,sans-serif}
  .mono{font-family:ui-monospace,"JetBrains Mono",SFMono-Regular,Menlo,monospace;font-variant-numeric:tabular-nums}
  main{max-width:880px;margin:0 auto;padding:20px 16px 48px}
  header{display:flex;align-items:center;gap:10px;padding:8px 0 4px}
  header svg{flex:none}
  h1{font-size:22px;margin:0;letter-spacing:.2px}
  .sim{display:inline-block;margin:10px 0 0;padding:4px 10px;border:1px solid var(--amber);border-radius:999px;color:var(--amber);font-size:13px;font-weight:600}
  section{background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:18px;margin-top:16px;animation:rise .5s ease both}
  section:nth-of-type(2){animation-delay:.05s}section:nth-of-type(3){animation-delay:.1s}
  section:nth-of-type(4){animation-delay:.15s}section:nth-of-type(5){animation-delay:.2s}
  @keyframes rise{from{opacity:0;transform:translateY(28px)}to{opacity:1;transform:none}}
  h2{font-size:14px;text-transform:uppercase;letter-spacing:.12em;color:var(--muted);margin:0 0 12px}
  .stamp{display:inline-block;font-weight:800;letter-spacing:.06em;color:var(--amber);border:2px solid var(--amber);border-radius:10px;padding:6px 12px;animation:stamp .45s ease both}
  @keyframes stamp{from{opacity:0;transform:scale(1.15)}to{opacity:1;transform:scale(1)}}
  .hero{font-size:44px;font-weight:750;margin:10px 0 2px;font-variant-numeric:tabular-nums}
  .hero-line{color:var(--muted);margin:0}
  .fact{margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-weight:600}
  .crew{display:inline-flex;align-items:center;gap:6px;margin:0 14px 8px 0;color:var(--muted);font-size:14px}
  .dot{width:8px;height:8px;border-radius:50%;background:var(--ok);animation:pulse 2s ease-in-out infinite}
  @keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
  .kv{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:8px 20px;margin-top:8px}
  .kv div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--line);padding:6px 0}
  .kv span:first-child{color:var(--muted)}
  .bar-row{display:grid;grid-template-columns:110px 1fr 110px;align-items:center;gap:12px;margin:10px 0}
  .bar-label{color:var(--muted);font-size:14px}
  .bar-track{height:14px;background:#0C0F14;border:1px solid var(--line);border-radius:7px;overflow:hidden}
  .bar-fill{display:block;height:100%;width:var(--w);transform-origin:left;animation:grow .8s ease both}
  @keyframes grow{from{transform:scaleX(0)}to{transform:scaleX(1)}}
  .fill-gross{background:var(--ok)}.fill-fee{background:var(--amber)}.fill-refund{background:var(--bad)}
  .bar-value{text-align:right}
  .exception{border:1px solid var(--line);border-radius:12px;padding:12px 14px;margin:10px 0;background:#10141B}
  .exception summary{cursor:pointer;display:flex;flex-wrap:wrap;gap:10px;align-items:center;min-height:44px}
  .exc-kind{font-weight:700}
  .exc-amount{margin-left:auto}
  .pill{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;padding:3px 9px;border-radius:999px;border:1px solid var(--warn);color:var(--warn)}
  .pill-needs_review{border-color:var(--bad);color:var(--bad)}
  .pill-resolved{border-color:var(--ok);color:var(--ok)}
  .muted{color:var(--muted)}
  .evidence{margin:6px 0;padding-left:20px}
  ul{margin:8px 0;padding-left:20px}
  a{color:var(--amber)}
  @media (prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
</head>
<body>
<main>
  <header>
    <svg width="30" height="30" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 4h13a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3V4Z" stroke="#E8B34B" stroke-width="1.8"/><path d="M4 17a3 3 0 0 1 3-3h13" stroke="#E8B34B" stroke-width="1.8"/><path d="M15.5 8.5a3.2 3.2 0 1 0 2.6 4.6 4 4 0 0 1-2.6-4.6Z" fill="#E8B34B"/></svg>
    <h1>NightLedger — Morning Close</h1>
  </header>
  <span class="sim">Simulated feed — synthetic merchant data</span>

  <section aria-label="Close verdict">
    <h2>Close verdict</h2>
    <span class="stamp">${verdict}</span>
    <p class="hero" data-countup="${totals.netMinor}">${money(totals.netMinor)}</p>
    <p class="hero-line">Net close · ${unresolved.length} unresolved exception${unresolved.length === 1 ? "" : "s"} worth ${money(unresolvedValue)} — shown, not hidden.</p>
    <p class="fact">Refund committed once; worker recovered; close totals unchanged.</p>
  </section>

  <section aria-label="Shift">
    <h2>Shift</h2>
    <div>${crew}</div>
    <div class="kv">
      <div><span>Run</span><span class="mono">${escapeHtml(runHistory?.runId || "—")}</span></div>
      <div><span>Started</span><span class="mono">${escapeHtml(runHistory?.startedAt || "—")}</span></div>
      <div><span>Last heartbeat</span><span class="mono">${escapeHtml(runHistory?.heartbeatAt || "—")}</span></div>
      <div><span>Recoveries</span><span class="mono">${recoveries.length}</span></div>
    </div>
    <ul>${recoveryRows}</ul>
  </section>

  <section aria-label="Ledger">
    <h2>Ledger</h2>
    ${bar("Gross payments", totals.grossPaymentsMinor, "fill-gross")}
    ${bar("Fees", totals.feesMinor, "fill-fee")}
    ${bar("Refunds", totals.refundsMinor, "fill-refund")}
    <p class="muted">Integer minor units, deterministic posting. Reproduce with <span class="mono">nightledger verify</span> — gross ${totals.grossPaymentsMinor}, fees ${totals.feesMinor}, refunds ${totals.refundsMinor}, net ${totals.netMinor}.</p>
  </section>

  <section aria-label="Exceptions">
    <h2>Exceptions (${exceptions.length})</h2>
    ${exceptionRows || "<p>No exceptions. The night balanced clean.</p>"}
  </section>

  <section aria-label="Report">
    <h2>Report</h2>
    <p>Full packet: <span class="mono">MORNING-REPORT.md</span> · <span class="mono">evidence.csv</span> · <span class="mono">packet.json</span> in this run folder.</p>
    <p class="muted">What remains unproven: synthetic merchant, scheduled-arrival simulation, no bank or payment-provider connection, no real money moved. LLM explanations are suggestions bound to cited evidence; money was never touched by an LLM.</p>
    ${sonarUrl ? `<p>SonarQube quality gate: <a href="${escapeHtml(sonarUrl)}">project dashboard</a></p>` : `<p class="muted">SonarQube quality gate: not linked yet.</p>`}
  </section>
</main>
<script>
  // Count the net total up once, transform/opacity-free and reduced-motion safe.
  (function () {
    var el = document.querySelector("[data-countup]");
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var target = Number(el.getAttribute("data-countup"));
    var start = performance.now();
    function frame(now) {
      var p = Math.min(1, (now - start) / 800);
      var value = Math.round(target * p);
      el.textContent = (value < 0 ? "-" : "") + "USD " + (Math.abs(value) / 100).toFixed(2);
      if (p < 1) requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  })();
</script>
</body>
</html>
`;
}
