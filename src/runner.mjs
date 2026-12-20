// Overnight shift runner.
//
// One run = one folder runs/<runId>/ with the SQLite store, an append-only
// timestamped log, an atomic checkpoint, and (at close) the morning packet
// + dashboard. Events arrive in waves across the observation window
// (scheduled-arrival simulation, labelled everywhere); between waves the
// runner heartbeats. The runner is resumable by design: kill it at any
// point — planned pull-the-plug included — and the next invocation picks
// up from the checkpoint with the original wall-clock start, so the run
// log stays an honest >=6h wall-clock record. A watchdog cron resumes it
// in bounded chunks, which is what survives VM replacement.

import fs from "node:fs";
import path from "node:path";
import { generateFeed, FEED_WINDOW_MINUTES } from "./feed.mjs";
import { openStore, updateHeartbeat, recordRecovery } from "./store.mjs";
import { reconcile } from "./reconcile.mjs";
import { investigateExceptions } from "./investigate.mjs";
import {
  buildClosePacket,
  renderClosePacketMarkdown,
  renderEvidenceCsv,
  verifyPacket,
} from "./close-packet.mjs";
import { renderDashboard } from "./dashboard.mjs";
import { writeCheckpointAtomic, readCheckpoint } from "./recovery.mjs";

export const EXIT_PLUGGED = 42; // planned pull-the-plug: watchdog resumes
export const EXIT_CHUNK = 43; // bounded chunk done: watchdog resumes later

const sleepReal = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function runShift({
  runDir,
  runId,
  seed = 42,
  windowMinutes = FEED_WINDOW_MINUTES,
  tickMs = 30_000,
  speed = 1, // simulated minutes per real minute; 1 = honest wall clock
  maxWallMinutes = null, // bounded chunk for the watchdog cron
  pullThePlugAtMinute = null, // simulated minute of the planned crash
  provider = null, // LLM provider for Investigator; null = skip, stay honest
  crewCheck = null, // async (packet) => Omega crew result; null = skip
  maxInvestigatorCalls = 6,
  log = console.log,
  now = () => Date.now(),
  sleep = sleepReal,
} = {}) {
  fs.mkdirSync(runDir, { recursive: true });
  const checkpointPath = path.join(runDir, "checkpoint.json");
  const logPath = path.join(runDir, "run-log.jsonl");
  const store = openStore(path.join(runDir, "nightledger.db"));

  const emit = (kind, message, extra = {}) => {
    const line = { at: new Date(now()).toISOString(), kind, message, ...extra };
    fs.appendFileSync(logPath, JSON.stringify(line) + "\n");
    log(`[${line.at}] ${message}`);
    return line;
  };

  let state = readCheckpoint(checkpointPath);
  const resumed = Boolean(state);
  if (!state) {
    state = {
      runId,
      seed,
      windowMinutes,
      startedAtWall: new Date(now()).toISOString(),
      plugged: false,
      finished: false,
      investigatorCallsUsed: 0,
    };
    store
      .prepare("INSERT OR IGNORE INTO runs (run_id, started_at, heartbeat_at) VALUES (?, ?, ?)")
      .run(runId, state.startedAtWall, state.startedAtWall);
    writeCheckpointAtomic(checkpointPath, state);
    emit("start", `NightLedger shift started run=${runId} window=${windowMinutes}m simulated feed — synthetic merchant data`);
  } else if (state.finished) {
    emit("status", `run=${runId} already finished; nothing to do`);
    store.close();
    return { status: "finished", runId, resumed: true };
  } else {
    emit("resume", `NightLedger shift resumed run=${runId} started=${state.startedAtWall} plugged=${state.plugged}`);
  }

  const feed = generateFeed(state.seed);
  const startedMs = new Date(state.startedAtWall).getTime();
  const chunkStartMs = now();
  const elapsedSimMinutes = () =>
    Math.min(state.windowMinutes, ((now() - startedMs) / 60_000) * speed);

  try {
    for (;;) {
      const elapsed = elapsedSimMinutes();
      const due = feed.filter((e) => e.arrivalOffsetMinutes <= elapsed);
      const ingested = store.prepare("SELECT count(*) AS c FROM events").get().c;
      if (due.length > ingested) {
        const summary = reconcile(store, due.slice(ingested), {
          runId,
          finalize: false,
          seqOffset: ingested,
          allFeedEvents: feed,
        });
        emit(
          "wave",
          `wave committed events=${due.length}/${feed.length} net=${summary.netMinor} exceptions=${summary.exceptions.length}`,
          { elapsedSimMinutes: Math.round(elapsed), netMinor: summary.netMinor },
        );
      }
      updateHeartbeat(store, runId);
      emit("heartbeat", `heartbeat elapsed=${Math.round(elapsed)}m/${state.windowMinutes}m events=${due.length}/${feed.length}`);

      if (
        pullThePlugAtMinute !== null &&
        !state.plugged &&
        elapsed >= pullThePlugAtMinute &&
        elapsed < state.windowMinutes
      ) {
        state.plugged = true;
        writeCheckpointAtomic(checkpointPath, state);
        recordRecovery(store, runId, new Error("planned pull-the-plug (simulated crash)"));
        emit("plug", "PULL-THE-PLUG planned crash — exiting for watchdog resume; totals must not change");
        store.close();
        return { status: "plugged", runId, exitCode: EXIT_PLUGGED };
      }

      if (elapsed >= state.windowMinutes) break;

      if (maxWallMinutes !== null && now() - chunkStartMs >= maxWallMinutes * 60_000) {
        writeCheckpointAtomic(checkpointPath, state);
        emit("chunk", "bounded chunk complete — watchdog will resume; checkpoint saved");
        store.close();
        return { status: "chunk", runId, exitCode: EXIT_CHUNK };
      }

      // Sleep until the next event wave or the next heartbeat, whichever first.
      const nextArrival = feed.find((e) => e.arrivalOffsetMinutes > elapsed);
      const untilNextMs = nextArrival
        ? ((nextArrival.arrivalOffsetMinutes - elapsed) / speed) * 60_000
        : tickMs;
      await sleep(Math.max(10, Math.min(tickMs, untilNextMs)));
    }

    // Close: finalize (unpaid orders), investigate within quota, crew check.
    const summary = reconcile(store, [], { runId, finalize: true, allFeedEvents: feed });
    emit("close", `feed complete net=${summary.netMinor} exceptions=${summary.exceptions.length}; closing the books`);

    if (provider) {
      const result = await investigateExceptions(store, provider, {
        maxCalls: maxInvestigatorCalls,
      });
      state.investigatorCallsUsed += result.callsUsed;
      emit(
        "investigate",
        `investigator explained=${result.explained} needs_review=${result.needsReview} calls=${result.callsUsed}`,
      );
    } else {
      emit("investigate", "investigator skipped (no provider configured); exceptions stay open/needs_review");
    }

    const packet = buildClosePacket(store, { runId });

    if (crewCheck) {
      try {
        const crew = await crewCheck(packet);
        packet.omegaCrew = crew;
        emit("omega", `omega crew status=${crew.status} steps=${crew.steps?.length ?? 0} checkpoints=${crew.checkpoints}`);
      } catch (err) {
        packet.omegaCrew = { status: "failed", error: err.message };
        emit("omega", `omega crew failed honestly: ${err.message}`);
      }
    }

    const verified = verifyPacket(store, packet);
    packet.verified = verified;
    packet.simulation =
      "Simulated feed — synthetic merchant data. Scheduled arrival is a simulation; no real money moved.";
    fs.writeFileSync(path.join(runDir, "packet.json"), JSON.stringify(packet, null, 2));
    fs.writeFileSync(path.join(runDir, "MORNING-REPORT.md"), renderClosePacketMarkdown(packet));
    fs.writeFileSync(path.join(runDir, "evidence.csv"), renderEvidenceCsv(packet));
    fs.writeFileSync(
      path.join(runDir, "dashboard.html"),
      renderDashboard(packet, { events: feed }),
    );
    store
      .prepare("UPDATE runs SET verdict = ?, heartbeat_at = ? WHERE run_id = ?")
      .run(verified ? "closed" : "verify_failed", new Date(now()).toISOString(), runId);
    state.finished = true;
    writeCheckpointAtomic(checkpointPath, state);
    emit(
      "finished",
      `morning close ready net=${packet.totals.netMinor} verified=${verified} report=${path.join(runDir, "MORNING-REPORT.md")}`,
    );
    store.close();
    return { status: "finished", runId, packet, verified, exitCode: 0 };
  } catch (err) {
    try {
      recordRecovery(store, runId, err);
      writeCheckpointAtomic(checkpointPath, state);
      emit("error", `runner error recorded for recovery: ${err.message}`);
    } finally {
      store.close();
    }
    throw err;
  }
}

export function readRunStatus(runDir) {
  const state = readCheckpoint(path.join(runDir, "checkpoint.json"));
  if (!state) return null;
  const logPath = path.join(runDir, "run-log.jsonl");
  const lines = fs.existsSync(logPath)
    ? fs.readFileSync(logPath, "utf8").trim().split("\n").filter(Boolean)
    : [];
  return {
    ...state,
    logLines: lines.length,
    lastLog: lines.length ? JSON.parse(lines[lines.length - 1]) : null,
  };
}
