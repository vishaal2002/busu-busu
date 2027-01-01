#!/bin/sh
# Renders the film with build-film.mjs from the explainer-video engine, in pieces that run side by side, then adds the mix.
#   EXPLAINER_ROOT=... EXPLAINER_PYTHON=... ./render.sh 16:9 [13-17.2 ...]
# Pieces that are already in out/pieces are kept: name the ones to shoot again, or say "join" to shoot none.
set -e
here=$(cd "$(dirname "$0")" && pwd)
aspect=$1; shift
name=$(echo "$aspect" | tr ':' 'x')
all="0-13 13-24.9 24.9-34 34-42.4 42.4-52.9 52.9-59"
pieces="$here/out/pieces"
mkdir -p "$pieces"
export EXPLAINER_READY_TIMEOUT_MS=60000
pids=""
[ "$1" = join ] && set -- "" && only=join
for p in ${*:-$all}; do
  [ "$only" = join ] && break
  node "$EXPLAINER_ROOT/core/build-film.mjs" "$here/index.html?from=${p%-*}&to=${p#*-}" --aspect "$aspect" --fps 30 --no-voice --out "$pieces/$name-$p.mp4" &
  pids="$pids $!"
done
for pid in $pids; do wait "$pid"; done
# Each piece has half a second too much. Cut them to the frame, join them, and add the mix.
inputs=""; cuts=""; joined=""; n=0
for p in $all; do
  [ -f "$pieces/$name-$p.mp4" ] || { echo "Still to shoot: $p"; exit 0; }
  frames=$(awk "BEGIN { printf \"%d\", (${p#*-} - ${p%-*}) * 30 + 0.5 }")
  inputs="$inputs -i $name-$p.mp4"
  cuts="$cuts[$n:v]trim=end_frame=$frames,setpts=PTS-STARTPTS[v$n];"
  joined="$joined[v$n]"
  n=$((n + 1))
done
cd "$pieces"
ffmpeg -y -v error $inputs -i "$here/audio/stems/mix-$name.wav" -filter_complex "$cuts${joined}concat=n=$n:v=1:a=0,scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p[v]" -map "[v]" -map "$n:a" \
  -c:v libx264 -preset slow -crf 20 -maxrate 24M -bufsize 48M -profile:v high -pix_fmt yuv420p -color_primaries bt709 -color_trc bt709 -colorspace bt709 \
  -c:a aac -b:a 320k -movflags +faststart -metadata title="Busu Busu" "$here/out/busu-busu-launch-$name.mp4"
echo "out/busu-busu-launch-$name.mp4"
