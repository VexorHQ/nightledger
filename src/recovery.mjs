// src/recovery.mjs
// F4 — crash-safe recovery

import fs from "node:fs";

export function writeCheckpointAtomic(path, state) {
  const tmpPath = `${path}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state));
  fs.renameSync(tmpPath, path);
}

export function readCheckpoint(path) {
  try {
    if (!fs.existsSync(path)) return null;
    const data = fs.readFileSync(path, "utf8");
    return JSON.parse(data);
  } catch (err) {
    // Return null on corrupt
    return null;
  }
}
