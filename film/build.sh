#!/bin/sh
# Bundles the film and the sound recorder. Both use the app's own code from ../src.
set -e
cd "$(dirname "$0")/.."
npx esbuild film/src/main.js --bundle --format=esm "--external:/core/*" --outfile=film/film.js --log-level=warning
npx esbuild film/audio/stems.src.js --bundle --format=esm --outfile=film/audio/stems.js --log-level=warning
npx esbuild src/lib/sound.ts --bundle --format=esm --outfile=film/audio/sound.js --log-level=warning
