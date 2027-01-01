import { BufferAttribute, BufferGeometry, Material, Texture, WebGLRenderer, WebGLRenderTarget } from "three";

/**
 * Busu Busu is a simulation: springs, balls, a brain. To jump to any moment of the film, every
 * number in it is put back to how it was on the first frame, and the shot is played again from there.
 */
const skip = (v) =>
  // What has been sent to the graphics card is counted, and the count must never go back.
  v instanceof BufferAttribute || v instanceof BufferGeometry || v instanceof Material || v instanceof Texture || v instanceof WebGLRenderer || v instanceof WebGLRenderTarget
  || v.keep === true || v instanceof Node || v instanceof EventTarget || ArrayBuffer.isView(v) || v instanceof WeakMap || v instanceof Promise;

export function snapshot(...roots) {
  const seen = new Map();
  const todo = [...roots];
  while (todo.length) {
    const o = todo.pop();
    if (o === null || typeof o !== "object" || seen.has(o) || skip(o)) continue;
    if (o instanceof Map || o instanceof Set) {
      const items = [...o];
      seen.set(o, { items });
      todo.push(...(o instanceof Map ? o.values() : items));
      continue;
    }
    const list = Array.isArray(o) ? o.slice() : null;
    const props = [];
    if (list) todo.push(...list);
    else for (const key of Object.keys(o)) {
      const d = Object.getOwnPropertyDescriptor(o, key);
      if (!d || !("value" in d) || typeof d.value === "function") continue;
      if (d.writable) props.push([key, d.value]);
      todo.push(d.value);
    }
    seen.set(o, { list, props });
  }
  return () => {
    for (const [o, was] of seen) {
      if (was.items) {
        o.clear();
        for (const i of was.items) o instanceof Map ? o.set(i[0], i[1]) : o.add(i);
      } else if (was.list) {
        o.length = 0;
        for (const v of was.list) o.push(v);
      } else for (const [key, value] of was.props) o[key] = value;
    }
  };
}
