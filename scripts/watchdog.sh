#!/bin/sh
# NightLedger watchdog: resume the shift in one bounded chunk.
# Invoked by a cron job every 15 minutes during the overnight run, so a
# VM replacement or a planned pull-the-plug only costs one heartbeat.
# Exit codes from the runner: 0 finished, 42 plugged (resume next tick),
# 43 chunk complete (resume next tick). Anything else is a real error.
set -u
cd "$(dirname "$0")/.." || exit 1
RUN_ID="${NIGHTLEDGER_RUN_ID:-night-1}"
CHUNK_MINUTES="${NIGHTLEDGER_CHUNK_MINUTES:-13}"
PLUG_AT="${NIGHTLEDGER_PLUG_AT_MINUTE:-180}"

# Investigator + Omega crew only fire in the closing chunk, inside the
# reserved quota. The Gemini key arrives via the node-gemini wrapper env;
# without it the runner still closes honestly with exceptions open.
if [ -x ../bin/node-gemini ]; then
  ../bin/node-gemini src/cli.mjs resume --run "$RUN_ID" \
    --max-wall-minutes "$CHUNK_MINUTES" --plug-at-minute "$PLUG_AT" \
    --investigate --max-investigator-calls 6
else
  node src/cli.mjs resume --run "$RUN_ID" \
    --max-wall-minutes "$CHUNK_MINUTES" --plug-at-minute "$PLUG_AT"
fi
code=$?
case "$code" in
  0) echo "watchdog: shift finished" ;;
  42) echo "watchdog: pull-the-plug recorded; next tick resumes" ;;
  43) echo "watchdog: chunk complete; next tick resumes" ;;
  *) echo "watchdog: runner error exit=$code" >&2 ;;
esac
exit "$code"
