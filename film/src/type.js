import { clamp, mix, smooth } from "../../src/busu3d/math";
import captions from "./captions.json";

const FONT = '"Gabarito Variable"';
const INK = { dawn: ["#47091c", "#ffe1d8"], day: ["#022725", "#d3fff2"], dusk: ["#3a1a02", "#ffedbd"], night: ["#eef1ff", "#16214f"] };
const pop = (t) => { const k = clamp(t); return 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2; };
const out = (t) => 1 - (1 - clamp(t)) ** 4;

/** Words, set letter by letter so that each can have a life of its own. */
function letters(st, text, x, y, { size, weight = 800, color, track = -0.022, align = "center", move, alpha = 1, role = "title" }) {
  const { ctx } = st;
  ctx.save();
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = color;
  const gap = size * track;
  const wide = (s) => ctx.measureText(s).width + gap * s.length;
  const all = wide(text) - gap;
  const from = align === "center" ? x - all / 2 : x;
  let [x0, y0, x1, y1, seen] = [Infinity, Infinity, -Infinity, -Infinity, 0];
  [...text].forEach((c, i) => {
    if (c === " ") return;
    const w = ctx.measureText(c).width;
    const m = move?.(i, text.length) ?? {};
    const a = alpha * (m.alpha ?? 1);
    if (a <= 0.003) return;
    const cx = from + wide(text.slice(0, i)) + w / 2 + (m.x ?? 0);
    const cy = y + (m.y ?? 0);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(cx, cy - size * 0.32);
    ctx.rotate(m.turn ?? 0);
    ctx.scale(m.scale ?? 1, m.scale ?? 1);
    if (m.blur > 0.3) ctx.filter = `blur(${m.blur.toFixed(1)}px)`;
    ctx.fillText(c, -w / 2, size * 0.32);
    ctx.restore();
    x0 = Math.min(x0, cx - w / 2); x1 = Math.max(x1, cx + w / 2);
    y0 = Math.min(y0, cy - size * 0.74); y1 = Math.max(y1, cy + size * 0.2);
    seen = Math.max(seen, a);
  });
  ctx.restore();
  // What the read check looks at is where the letters really are.
  if (seen >= 0.25) st.frameTexts.push({ text, role, x0: Math.round(x0), y0: Math.round(y0), x1: Math.round(x1), y1: Math.round(y1), alpha: Number(seen.toFixed(2)) });
  return all;
}

/** Comes up out of a blur, one letter after another, and goes all at once. */
const rise = (t, from, to, step = 0.022, far = 0.5) => (i) => {
  const k = out((t - from - i * step) / 0.5);
  const gone = smooth(to - 0.22, to, t);
  return { alpha: k * (1 - gone), y: (1 - k) * 34 * far * 2 - gone * 10, blur: (1 - k) * 9 + gone * 5, scale: mix(0.92, 1, k) };
};

/** The tall film is mostly watched without sound, so there the words are said on screen too. */
function spoken(st, time, color) {
  const line = captions.find((c) => time >= c.start - 0.05 && time < c.end);
  if (!line) return;
  const size = 58;
  const { ctx } = st;
  ctx.font = `800 ${size}px ${FONT}`;
  const wide = (words) => ctx.measureText(words.map((w) => w.text).join(" ")).width;
  // On two lines, both about as long as each other.
  const { words } = line;
  let rows = [words];
  if (wide(words) > st.safe.w) {
    const cut = words.map((_, i) => i).slice(1).sort((a, b) => Math.max(wide(words.slice(0, a)), wide(words.slice(a))) - Math.max(wide(words.slice(0, b)), wide(words.slice(b))))[0];
    rows = [words.slice(0, cut), words.slice(cut)];
  }
  const gone = 1 - smooth(line.end - 0.16, line.end, time);
  rows.forEach((row, r) => {
    const text = row.map((w) => w.text).join(" ");
    const starts = row.flatMap((w, i) => [...(i ? " " : ""), ...w.text].map(() => w.start));
    letters(st, text, st.W / 2, 1672 + (r - rows.length + 1) * size * 1.12, {
      size, color, role: "caption",
      move: (i) => { const k = out((time - starts[i] + 0.06) / 0.28); return { alpha: k * gone, y: (1 - k) * 20, scale: mix(0.86, 1, k) }; },
    });
  });
}

/** What Busu Busu asks, in its own bubble, with its own answers. */
function ask(st, w, t) {
  const since = t - w.ask;
  if (since < 0) return;
  const tall = st.isPortrait;
  const { ctx } = st;
  const [ink, on] = INK.dusk;
  const s = tall ? 1.12 : 1;
  const W = 620 * s, H = 388 * s;
  const at = tall ? { x: (st.W - W) / 2, y: 150 } : { x: 1196, y: 276 };
  const tail = tall ? { x: at.x + W / 2, y: at.y + H } : { x: at.x, y: at.y + H * 0.42 };
  const k = Math.max(pop(since / 0.42), 0);
  ctx.save();
  ctx.translate(tail.x, tail.y);
  ctx.scale(k, k);
  ctx.translate(-tail.x, -tail.y);
  ctx.shadowColor = "rgba(8,10,30,0.35)";
  ctx.shadowBlur = 50;
  ctx.shadowOffsetY = 18;
  ctx.fillStyle = ink;
  ctx.beginPath();
  ctx.roundRect(at.x, at.y, W, H, 42 * s);
  if (tall) { ctx.moveTo(tail.x - 30, tail.y - 2); ctx.lineTo(tail.x + 30, tail.y - 2); ctx.lineTo(tail.x, tail.y + 34); } else { ctx.moveTo(tail.x + 2, tail.y - 28); ctx.lineTo(tail.x + 2, tail.y + 28); ctx.lineTo(tail.x - 32, tail.y); }
  ctx.fill();
  ctx.restore();
  if (since < 0.1) return;
  const left = at.x + 46 * s;
  letters(st, "How are you, really?", left, at.y + 92 * s, { size: 60 * s, color: on, align: "left", move: rise(since, 0.14, 99, 0.016, 0.3) });
  const rows = ["Wound up", "Worn out", "Stiff", "Something's on my mind"];
  rows.forEach((text, i) => {
    letters(st, text, left, at.y + (164 + i * 58) * s, { size: 38 * s, weight: 700, color: on, track: -0.008, align: "left", role: "body", move: rise(since, 0.6 + i * 0.13, 99, 0.006, 0.3) });
  });
}

const REMEDY = { wound: "Breathe together", worn: "Rest your eyes", stiff: "Get up and move", mind: "Let it go" };

export function overlay(st, w, { shot, t }, time) {
  const tall = st.isPortrait;
  const paint = w.room.stage.paint;
  const bright = shot.set === "room" ? (paint.paper.r * 0.3 + paint.paper.g * 0.6 + paint.paper.b * 0.1) * w.lamp.paper : 0;
  const light = bright < 0.17;
  const signal = { reveal: "dusk", stiff: "dusk", wound: "day", end: "day", worn: "dawn", sunrise: "dawn", day: time < 19.6 ? "dawn" : time < 21.6 ? "day" : "dusk" }[shot.name] ?? "night";
  const ink = light ? "#eef1ff" : INK[signal][0];

  if (shot.name === "visit") ask(st, w, t);
  if (!tall && shot.name === "eye") letters(st, "Don't look now.", st.safe.left + 30, 930, { size: 84, color: "#eef1ff", align: "left", move: rise(time, 0.5, 1.95, 0.03) });
  if (!tall && REMEDY[shot.name]) {
    const from = { wound: 0.95, worn: 1.1, stiff: 0.95, mind: 3.05 }[shot.name];
    letters(st, REMEDY[shot.name], shot.name === "mind" ? 590 : st.W / 2, shot.name === "mind" ? 590 : 992, { size: shot.name === "mind" ? 128 : 62, color: ink, move: rise(t, from, shot.end - shot.start + 0.3, 0.02) });
  }
  if (shot.name === "end") {
    // The sneeze gets everything.
    const since = t - 4.17;
    const blown = (seed) => (i, n) => {
      if (since < 0) return {};
      const side = (i - n / 2) / n;
      const late = Math.max(since - Math.abs(side) * 0.1, 0);
      const k = Math.exp(-late * 3.4) * Math.sin(Math.min(late * 7.5, Math.PI * 3));
      const r = Math.sin(i * 12.9898 + seed) * 43758.5453;
      const f = r - Math.floor(r);
      return { x: k * side * (tall ? 260 : 620), y: -k * (70 + f * 150), turn: k * (f - 0.5) * 3.4 };
    };
    const both = (a, b) => (i, n) => ({ ...a(i, n), ...(since >= 0 ? blown(b)(i, n) : {}) });
    if (tall) {
      letters(st, "Go on,", st.W / 2, 1462, { size: 124, color: ink, move: both(rise(time, 53.6, 99, 0.03), 1) });
      letters(st, "take a break.", st.W / 2, 1588, { size: 124, color: ink, move: both(rise(time, 54.15, 99, 0.025), 2) });
      letters(st, "Free for Mac and Windows", st.W / 2, 1672, { size: 44, weight: 600, track: -0.005, color: ink, role: "body", move: both(rise(time, 55.2, 99, 0.008, 0.4), 3) });
    } else {
      letters(st, "Go on, take a break.", st.W / 2, 900, { size: 118, color: ink, move: both(rise(time, 53.6, 99, 0.03), 1) });
      letters(st, "Free for Mac and Windows", st.W / 2, 974, { size: 40, weight: 600, track: -0.005, color: ink, role: "body", move: both(rise(time, 55.2, 99, 0.008, 0.4), 3) });
    }
  } else if (tall) {
    if (shot.name === "alone" && !w.black) {
      // The page is as white as the words.
      const { ctx } = st;
      const fall = ctx.createLinearGradient(0, 1330, 0, 1640);
      fall.addColorStop(0, "rgba(5,11,38,0)");
      fall.addColorStop(1, "rgba(5,11,38,0.82)");
      ctx.fillStyle = fall;
      ctx.fillRect(0, 1330, st.W, st.H - 1330);
    }
    spoken(st, time, shot.name === "visit" || shot.name === "alone" || shot.name === "eye" ? "#eef1ff" : ink);
  }
}

export function posterType(st) {
  const still = () => ({});
  const color = "#eef1ff";
  letters(st, "Busu", 100, 716, { size: 224, weight: 850, track: -0.03, color, align: "left", move: still });
  letters(st, "Busu", 100, 890, { size: 224, weight: 850, track: -0.03, color, align: "left", move: still });
  letters(st, "Go on, take a break.", 110, 986, { size: 56, weight: 600, track: -0.012, color, align: "left", move: still });
}
