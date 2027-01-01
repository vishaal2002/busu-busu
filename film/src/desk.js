import { CanvasTexture, SRGBColorSpace } from "three";

/** Somebody's evening: one document, one line that never gets finished. */
export const TYPED = "Just one more paragraph. Then I'll stop.";
const FONT = '"Gabarito Variable"';
const LINES = [1, 0.96, 0.99, 0.93, 0.62, 0, 0.98, 0.95, 1, 0.9, 0.97, 0.4];

export class Desk {
  constructor(w, h) {
    this.canvas = document.createElement("canvas");
    this.canvas.width = w;
    this.canvas.height = h;
    this.ctx = this.canvas.getContext("2d");
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.key = "";
  }

  /** `typed` letters so far, and whether the cursor is showing. */
  draw(typed, caret) {
    const key = `${typed} ${caret}`;
    if (key === this.key) return;
    this.key = key;
    const { ctx, canvas: { width: W, height: H } } = this;
    const tall = H > W;
    const wall = ctx.createLinearGradient(0, 0, W, H);
    wall.addColorStop(0, "#1b3a8f");
    wall.addColorStop(0.55, "#12265f");
    wall.addColorStop(1, "#0a1640");
    ctx.fillStyle = wall;
    ctx.fillRect(0, 0, W, H);
    const s = (tall ? W / 1080 : W / 1920) * (tall ? 1 : 1);
    const pw = tall ? 940 * s : 1060 * s;
    const x = tall ? (W - pw) / 2 : 250 * s;
    const y = tall ? 190 * s : 74 * s;
    ctx.save();
    ctx.shadowColor = "rgba(3,8,32,0.55)";
    ctx.shadowBlur = 70 * s;
    ctx.shadowOffsetY = 26 * s;
    ctx.fillStyle = "#f4f5fb";
    ctx.beginPath();
    ctx.roundRect(x, y, pw, tall ? H - y - 560 * s : H, 22 * s);
    ctx.fill();
    ctx.restore();
    const left = x + 96 * s;
    const wide = pw - 192 * s;
    ctx.fillStyle = "#16214f";
    ctx.font = `800 ${58 * s}px ${FONT}`;
    ctx.letterSpacing = `${-1.2 * s}px`;
    ctx.textBaseline = "alphabetic";
    ctx.fillText("Chapter five", left, y + 150 * s);
    ctx.letterSpacing = "0px";
    let at = y + 226 * s;
    ctx.fillStyle = "#c9cfe4";
    for (const l of LINES) {
      if (l) {
        ctx.beginPath();
        ctx.roundRect(left, at - 9 * s, wide * l, 15 * s, 8 * s);
        ctx.fill();
      }
      at += 41 * s;
    }
    // The line being written.
    ctx.font = `500 ${36 * s}px ${FONT}`;
    ctx.fillStyle = "#16214f";
    at += 44 * s;
    const words = TYPED.slice(0, typed).split(" ");
    let line = "";
    const flow = [];
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width > wide && line) {
        flow.push(line);
        line = w;
      } else line = next;
    }
    flow.push(line);
    flow.forEach((l, i) => ctx.fillText(l, left, at + i * 52 * s));
    const end = { x: left + ctx.measureText(flow.at(-1)).width + 5 * s, y: at + (flow.length - 1) * 52 * s };
    if (caret) ctx.fillRect(end.x, end.y - 31 * s, 3.5 * s, 41 * s);
    this.caret = end;
    this.texture.needsUpdate = true;
  }
}
