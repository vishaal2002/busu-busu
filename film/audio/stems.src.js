/**
 * Busu Busu's own voice, feet, paper and shore, played by the app's own code into files.
 * The app plays them live; here every sound is caught on its own, so the mix can put it on the frame it belongs to.
 */
import { reseed } from "../src/random";
import { createSoundscape } from "../../src/lib/soundscape";

const RATE = 48000;

/** One sound from src/lib/sound.ts. A fresh copy each time, because it keeps its first AudioContext. */
async function one(n, seconds, play) {
  reseed(900 + n);
  const ac = new OfflineAudioContext(2, RATE * seconds, RATE);
  ac.resume = () => Promise.resolve();
  window.AudioContext = function () { return ac; };
  const copy = new URL(`sound.js?copy=${n}`, import.meta.url).href;
  const sound = await import(copy);
  sound.primeAudio();
  play(sound);
  return ac.startRendering();
}

async function shore(scene, seconds, more) {
  reseed(77);
  const ac = new OfflineAudioContext(2, RATE * seconds, RATE);
  const s = createSoundscape(ac, ac.destination, scene, 1);
  s.fill(seconds);
  more?.(s);
  return ac.startRendering();
}

const CUES = ["hop", "land", "greet", "yawn", "sneeze", "shake", "giggle", "boop", "hum", "scratch", "tada", "twirl", "clap", "blast", "munch", "burp"];

window.record = async () => {
  const out = {};
  let n = 0;
  for (const name of CUES) out[name] = await one(n++, 3, (s) => s.cue(name));
  for (let i = 0; i < 4; i++) out[`step${i}`] = await one(n++, 1, (s) => s.footstep(1));
  for (let i = 0; i < 4; i++) out[`knock${i}`] = await one(n++, 1, (s) => s.thud(1.2));
  out.rustle = await one(n++, 1, (s) => s.rustle());
  out.purr = await one(n++, 5, (s) => s.purr());
  out.waves = await shore("waves", 24);
  out.bell = await shore("waves", 9, (s) => { s.setVolume(1); s.bell(); });
  return Object.fromEntries(Object.entries(out).map(([k, b]) => {
    const [l, r] = [b.getChannelData(0), b.getChannelData(1)];
    const all = new Float32Array(l.length * 2);
    for (let i = 0; i < l.length; i++) { all[i * 2] = l[i]; all[i * 2 + 1] = r[i]; }
    const bytes = new Uint8Array(all.buffer);
    let s = "";
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return [k, btoa(s)];
  }));
};
window.READY = true;
