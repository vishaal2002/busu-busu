// Turns the timed words into one caption a line, spelt the way they are written and not the way they are said.
import fs from "node:fs";
import { NARRATION } from "../src/timeline.js";

const here = new URL(".", import.meta.url);
const { words, engine } = JSON.parse(fs.readFileSync(new URL("stems/voice.json", here), "utf8"));
if (engine !== "edge-tts") throw new Error("A line was not spoken by the neural voice. Run voice.sh again.");
const lines = NARRATION.map(({ at, text }, i) => {
  const next = NARRATION[i + 1]?.at ?? Infinity;
  const spoken = words.filter((w) => w.start >= at && w.start < next);
  const written = text.split(" ");
  if (spoken.length !== written.length) throw new Error(`"${text}" has ${written.length} words, and ${spoken.length} were heard`);
  const timed = written.map((word, k) => ({ text: word, start: spoken[k].start, end: spoken[k].end }));
  return { text, start: timed[0].start, end: Number(Math.min(timed.at(-1).end + 0.55, next - 0.02).toFixed(3)), words: timed };
});
fs.writeFileSync(new URL("../src/captions.json", here), `${JSON.stringify(lines, null, 1)}\n`);
const clock = (s) => { const ms = Math.round(s * 1000); const p = (n, l = 2) => String(n).padStart(l, "0"); return `${p(Math.floor(ms / 3600000))}:${p(Math.floor(ms / 60000) % 60)}:${p(Math.floor(ms / 1000) % 60)},${p(ms % 1000, 3)}`; };
fs.mkdirSync(new URL("../out/", here), { recursive: true });
fs.writeFileSync(new URL("../out/busu-busu-launch.srt", here), lines.map((l, i) => `${i + 1}\n${clock(l.start)} --> ${clock(l.end)}\n${l.text}\n`).join("\n"));
console.log(`${lines.length} captions`);
