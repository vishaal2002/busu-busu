#!/bin/sh
# Speaks the script with the explainer-video engine, and writes the captions the film and the .srt are made from.
# EXPLAINER_ROOT: a checkout of github.com/kaomei/explainer-video. EXPLAINER_PYTHON: a Python with numpy, scipy, pillow and edge-tts.
set -e
here=$(cd "$(dirname "$0")" && pwd)
mkdir -p "$here/stems"
node --input-type=module -e "
import { NARRATION, DURATION } from '$here/../src/timeline.js';
import fs from 'node:fs';
fs.writeFileSync('$here/stems/lines.json', JSON.stringify(NARRATION.map(({ at, text, say }) => ({ at, text: say ?? text }))));
fs.writeFileSync('$here/stems/duration', String(DURATION));"
"$EXPLAINER_PYTHON" "$EXPLAINER_ROOT/core/audio/tts_align.py" --lines-file "$here/stems/lines.json" --film-duration "$(cat "$here/stems/duration")" \
  --voice en-US-AndrewMultilingualNeural --rate=-6% --out-wav "$here/stems/voice.wav" --out-json "$here/stems/voice.json"
node "$here/captions.mjs"
