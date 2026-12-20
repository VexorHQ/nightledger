#!/usr/bin/env node
// NightLedger CLI: seed · run · resume · status · export · verify ·
// plug-test · dashboard. The overnight run itself is supervised by a
// watchdog cron that resumes bounded chunks (see scripts/watchdog.sh),
// so a VM replacement mid-shift loses nothing but a heartbeat.

import fs from "node:fs";
import path from "node:path";
import { generateFeed } from "./feed.mjs";
import { openStore } from "./store.mjs";
import { buildClosePacket, verifyPacket } from "./close-packet.mjs";
import { renderDashboard } from "./dashboard.mjs";
import { runShift, readRunStatus, EXIT_PLUGGED, EXIT_CHUNK } from "./runner.mjs";

const args = process.argv.slice(2);
const command = args[0] || "status";
const flag = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : fallback;
};
const has = (name) => args.includes(`--${name}`);

const runId = flag("run", "night-1");
const runsRoot = flag("runs", path.join(process.cwd(), "runs"));
const runDir = path.join(runsRoot, runId);

async function providerAndCrew() {
  if (!has("investigate")) return { provider: null, crewCheck: null };
  const { geminiProvider } = await import("./gemini-provider.mjs");
  const { runOmegaCrewCheck } = await import("./omega-crew.mjs");
  const provider = geminiProvider();
  return {
    provider,
    crewCheck: has("no-crew") ? null : (packet) => runOmegaCrewCheck(provider, packet),
  };
}

async function shift(extra = {}) {
  const { provider, crewCheck } = await providerAndCrew();
  const result = await runShift({
    runDir,
    runId,
    seed: Number(flag("seed", 42)),
    windowMinutes: Number(flag("window-minutes", 390)),
    tickMs: Number(flag("tick-seconds", 30)) * 1000,
    speed: Number(flag("speed", 1)),
    maxWallMinutes: flag("max-wall-minutes") ? Number(flag("max-wall-minutes")) : null,
    pullThePlugAtMinute: flag("plug-at-minute") ? Number(flag("plug-at-minute")) : null,
    maxInvestigatorCalls: Number(flag("max-investigator-calls", 6)),
    provider,
    crewCheck,
    ...extra,
  });
  process.exitCode = result.exitCode ?? 0;
  return result;
}

switch (command) {
  case "seed": {
    const feed = generateFeed(Number(flag("seed", 42)));
    console.log(
      `synthetic feed: ${feed.length} events, window ${Math.round(Math.max(...feed.map((e) => e.arrivalOffsetMinutes)))}m, provenance=${feed[0].provenance}`,
    );
    for (const e of feed) {
      console.log(
        `  +${e.arrivalOffsetMinutes.toFixed(1)}m ${e.eventId} ${e.type} ${e.businessId} ${e.amountMinor}`,
      );
    }
    break;
  }
  case "run":
  case "resume":
    await shift();
    break;
  case "plug-test": {
    // Accelerated end-to-end proof: crash mid-shift, resume, totals hold.
    const plugAt = Number(flag("plug-at-minute", 120));
    const first = await shift({ speed: Number(flag("speed", 3900)), pullThePlugAtMinute: plugAt, tickMs: 50 });
    if (first.status === "plugged") {
      console.log("watchdog resume after pull-the-plug…");
      await shift({ speed: Number(flag("speed", 3900)), tickMs: 50 });
    }
    break;
  }
  case "status": {
    const status = readRunStatus(runDir);
    console.log(status ? JSON.stringify(status, null, 2) : `no run at ${runDir}`);
    break;
  }
  case "export":
  case "dashboard": {
    const store = openStore(path.join(runDir, "nightledger.db"));
    const packet = buildClosePacket(store, { runId });
    const feed = generateFeed(Number(flag("seed", 42)));
    fs.writeFileSync(path.join(runDir, "dashboard.html"), renderDashboard(packet, { events: feed }));
    fs.writeFileSync(path.join(runDir, "packet.json"), JSON.stringify(packet, null, 2));
    store.close();
    console.log(`dashboard + packet written to ${runDir}`);
    break;
  }
  case "verify": {
    const store = openStore(path.join(runDir, "nightledger.db"));
    const packetPath = path.join(runDir, "packet.json");
    const packet = fs.existsSync(packetPath)
      ? JSON.parse(fs.readFileSync(packetPath, "utf8"))
      : buildClosePacket(store, { runId });
    const ok = verifyPacket(store, packet);
    console.log(
      `verify ${ok ? "PASS" : "FAIL"} gross=${packet.totals.grossPaymentsMinor} fees=${packet.totals.feesMinor} refunds=${packet.totals.refundsMinor} net=${packet.totals.netMinor}`,
    );
    store.close();
    process.exitCode = ok ? 0 : 1;
    break;
  }
  default:
    console.log(
      "usage: nightledger <seed|run|resume|status|export|verify|plug-test|dashboard> [--run ID] [--runs DIR] [--investigate] [--plug-at-minute N] [--max-wall-minutes N] [--speed N]",
    );
    process.exitCode = command === "help" ? 0 : 2;
}

export { EXIT_PLUGGED, EXIT_CHUNK };
