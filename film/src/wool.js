import { Sign } from "../../src/busu3d/numeral";

/** How far letters are lifted in their tile, so that a p keeps its tail. */
const LIFT = 22;
const UNIT = 2.5 / 142;

/**
 * Any word, in the same wool as the name on the website. `rows` says where each word stands:
 * [middle x, floor y, z, height].
 */
export class Wool {
  constructor(light, font, text, density) {
    const proto = CanvasRenderingContext2D.prototype;
    const write = proto.fillText;
    proto.fillText = function (s, x, y) { write.call(this, s, x, y - LIFT); };
    try {
      this.sign = new Sign(light, font, text, density);
    } finally {
      proto.fillText = write;
    }
    this.sign.snap(0);
    this.sign.visible = false;
  }

  lay(rows) {
    const { sign } = this;
    sign.size = 1;
    this.sizes = new Map();
    sign.halves.forEach((word, i) => {
      const [x, y, z, size, gap = 0.06] = rows[i];
      let at = x - (word.reduce((w, l) => w + l.width + gap, -gap) * size) / 2;
      for (const l of word) {
        l.group.position.set(at + (l.width * size) / 2, y - LIFT * UNIT * size, z);
        this.sizes.set(l, size);
        at += (l.width + gap) * size;
      }
    });
  }

  /** One line, in the middle, words and all. */
  line(x, y, z, size, space = 0.62, gap = 0.06) {
    const wide = this.sign.halves.map((word) => word.reduce((w, l) => w + l.width + gap, -gap) * size);
    let at = x - (wide.reduce((a, b) => a + b, 0) + space * size * (wide.length - 1)) / 2;
    this.lay(wide.map((w) => {
      const row = [at + w / 2, y, z, size, gap];
      at += w + space * size;
      return row;
    }));
  }

  update(dt) {
    this.sign.update(dt);
    for (const [l, size] of this.sizes) l.group.scale.multiplyScalar(size);
  }
}
