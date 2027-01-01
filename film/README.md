# The launch film

[Here is a small copy of the film](../docs/media/film.mp4?raw=true), and [SCRIPT.md](SCRIPT.md) is the script. The full-size films are made in `out/`, and are too big to keep here.

Nothing here is part of the app or the website, and nothing in `../src` was changed for it.

## How it works

The film runs the app's own `Stage`, one 480th of a second at a time. Every shot starts from the same numbers and the
same dice, so any frame can be drawn again exactly.

| File | What it does |
|---|---|
| `src/timeline.js` | When shots begin, and what the narrator says when |
| `src/shots.js` | The twelve shots: where the camera is, what Busu Busu does, how it is lit |
| `src/lens.js` | The camera. Each frame is 16 pictures, which makes the motion blur and the soft focus, and then glow, tone and grain |
| `src/player.js`, `src/snapshot.js`, `src/random.js` | Play a shot, and go back to its beginning |
| `src/world.js`, `src/laptop.js`, `src/desk.js`, `src/wool.js`, `src/dust.js` | The set |
| `src/type.js` | Words on screen, and captions in the tall film |
| `audio/record.mjs`, `audio/stems.src.js` | Play the app's own voice, steps and sea into files, and note when each one happens in the film |
| `audio/voice.sh`, `audio/captions.mjs` | The narrator, the captions and the `.srt` |
| `audio/score.py` | The music and the mix, at -14 LUFS |

## Make it again

You need Chrome, FFmpeg, and the [explainer-video](https://github.com/kaomei/explainer-video) engine with its `npm install` done.

```sh
python3 -m venv ~/film-venv && ~/film-venv/bin/pip install numpy scipy pillow edge-tts
export EXPLAINER_ROOT=/path/to/explainer-video
export EXPLAINER_PYTHON=~/film-venv/bin/python

cd film
audio/voice.sh                      # the narrator. This sends the script to Microsoft's online voices
./build.sh                          # bundles the film
node audio/record.mjs               # Busu Busu's own sounds
(cd audio && for a in 16x9 9x16; do $EXPLAINER_PYTHON score.py $a stems/mix-$a.wav; done)
node "$EXPLAINER_ROOT/core/render/readcheck.mjs" index.html --aspect both
./render.sh 16:9
./render.sh 9:16
node poster.mjs
```

To shoot only one piece again, name it: `./render.sh 16:9 13-24.9`. After a change to the sound only, `./render.sh 16:9 join` is enough.
