import { Color, DataTexture, FloatType, Group, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, NearestFilter, PlaneGeometry, Quaternion, RGBAFormat, ShaderMaterial, SphereGeometry, Vector3 } from "three";
import { coatGeometry, emptyCoat, furUniforms, newHair, plant, strandMaterial } from "./fur";
import type { Light } from "./light";
import { clamp, seeded, type V3 } from "./math";

const ROWS = 3;

const RIDERS = {
  pars: /* glsl */ `
attribute float aBall;
uniform sampler2D uBalls;
vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`,
  length: /* glsl */ `
  vec4 ballAt = texelFetch(uBalls, ivec2(int(aBall), 0), 0);
  vec4 ballTurn = texelFetch(uBalls, ivec2(int(aBall), 1), 0);
  vec4 ballHue = texelFetch(uBalls, ivec2(int(aBall), 2), 0);
  if (ballAt.w <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }`,
  root: /* glsl */ `
  rootB = spin(ballTurn, aRoot) * ballAt.w + ballAt.xyz;
  skinN = spin(ballTurn, aNormal);`,
  move: /* glsl */ `
  float R = ballAt.w;
  p = spin(ballTurn, p) * R;
  next = spin(ballTurn, next) * R;
  // Wool settles where it rests on the floor.
  float low = clamp(1.0 - (p.y + R) / (R * 0.5), 0.0, 1.0);
  p.y = max(p.y, -ballAt.y + 0.004) ;
  next.y = max(next.y, -ballAt.y + 0.004);
  p.xz *= 1.0 + low * 0.05;
  p += ballAt.xyz;
  next += ballAt.xyz;`,
};

export interface Ball {
  id: string;
  radius: number;
  color: Color;
  at: Vector3;
  speed: Vector3;
  turn: Quaternion;
  spin: Vector3;
  /** Where it wants to be, for the week view. Free to roll when null. */
  home: Vector3 | null;
  size: number;
  asleep: boolean;
}

/** Solid things balls bounce off: x, y, z, radius. */
export type Bumper = [number, number, number, number];

/** Finished sessions, as wool you can throw about. */
export class PomPoms extends Group {
  readonly balls: Ball[] = [];
  private readonly texture: DataTexture;
  private readonly data: Float32Array;
  private readonly hair: Mesh;
  private readonly core: Mesh;
  readonly shadows: Mesh;
  private readonly shadowAt: InstancedBufferAttribute;
  private readonly v = new Vector3();
  private readonly q = new Quaternion();
  /** The floor in view: it widens with distance from the eye. */
  bounds = { eye: 9.7, slope: 0.32, near: 2.2, far: -1.6 };
  /** Called with how hard two things met. */
  onKnock: (hardness: number) => void = () => {};

  constructor(light: Light, private readonly capacity: number, private readonly perBall: number) {
    super();
    this.data = new Float32Array(capacity * ROWS * 4);
    this.texture = new DataTexture(this.data, capacity, ROWS, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;

    const total = capacity * perBall;
    const coat = emptyCoat(total);
    const clumps = new Float32Array(total);
    const which = new Float32Array(total);
    const rand = seeded(77);
    const hair = newHair();
    hair.color.setRGB(1, 1, 1);
    for (let i = 0; i < total; i++) {
      const y = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      const d: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      // Pom-poms are all hair: each strand starts well inside the ball.
      hair.length = 0.62 * (0.86 + 0.2 * rand());
      hair.width = 0.034 * Math.sqrt(900 / perBall);
      hair.comb = [(rand() - 0.5) * 0.7, (rand() - 0.5) * 0.7, (rand() - 0.5) * 0.7];
      plant(coat, clumps, i, [d[0] * 0.42, d[1] * 0.42, d[2] * 0.42], d, hair, rand);
      which[i] = Math.floor(i / perBall);
    }
    const g = coatGeometry(coat, 3);
    g.setAttribute("aBall", new InstancedBufferAttribute(which, 1));
    const fur = furUniforms(light);
    fur.uWind.value = 0.02;
    fur.uSheen.value = 0.1;
    const material = strandMaterial({ ...fur, uBalls: { value: this.texture } }, RIDERS);
    material.vertexShader = material.vertexShader
      .replaceAll("aInfo.y * uThin * taper * scale", "aInfo.y * ballAt.w * uThin * (1.0 - t * 0.35) * scale")
      .replaceAll("len * scale * 0.9", "ballAt.w * 0.3")
      .replace("aColor * uTint", "ballHue.rgb");
    this.hair = new Mesh(g, material);
    this.hair.frustumCulled = false;

    // The dense middle, where all the wool is tied together.
    const middle = new SphereGeometry(0.66, 20, 14);
    const cg = new InstancedBufferGeometry();
    cg.setAttribute("position", middle.getAttribute("position"));
    cg.setIndex(middle.getIndex());
    cg.setAttribute("aBall", new InstancedBufferAttribute(Float32Array.from({ length: capacity }, (_, i) => i), 1));
    this.core = new Mesh(cg, new ShaderMaterial({
      uniforms: { uBalls: { value: this.texture }, uKeyColor: light.uKeyColor, uSkyColor: light.uSkyColor, uKeyDir: light.uKeyDir },
      vertexShader: /* glsl */ `
        attribute float aBall; uniform sampler2D uBalls; uniform vec3 uKeyColor, uSkyColor, uKeyDir; varying vec3 vColor;
        void main() { vec4 at = texelFetch(uBalls, ivec2(int(aBall), 0), 0); vec3 c = texelFetch(uBalls, ivec2(int(aBall), 2), 0).rgb;
          vec3 n = normalize(position); vColor = (c * c * 0.6 + c * 0.1) * (uKeyColor * clamp(dot(n, uKeyDir) * 0.7 + 0.3, 0.0, 1.0) + uSkyColor) * 0.7;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(at.xyz + position * at.w, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        void main() { gl_FragColor = vec4(vColor, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.core.frustumCulled = false;

    const plane = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    const sg = new InstancedBufferGeometry();
    sg.setAttribute("position", plane.getAttribute("position"));
    sg.setIndex(plane.getIndex());
    this.shadowAt = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    sg.setAttribute("aAt", this.shadowAt);
    this.shadows = new Mesh(sg, new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec4 aAt; varying vec2 vP; varying float vLift;
        void main() { vP = position.xz * 2.0; vLift = aAt.y;
          vec3 p = vec3(aAt.x, 0.006, aAt.z) + position * aAt.w * (3.4 + aAt.y) + vec3(0.32, 0.0, -0.2) * (aAt.y + aAt.w * 0.7);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; varying float vLift;
        void main() { float d = length(vP); float a = pow(max(1.0 - d, 0.0), 1.7) * 0.62 / (1.0 + vLift * 2.5); gl_FragColor = vec4(vec3(0.02, 0.03, 0.05), a); }`,
    }));
    this.shadows.frustumCulled = false;
    this.shadows.renderOrder = -1;
    this.add(this.shadows, this.core, this.hair);
  }

  drop(ball: Omit<Ball, "speed" | "turn" | "spin" | "home" | "size" | "asleep">, drop = true): Ball {
    if (this.balls.length >= this.capacity) this.balls.shift();
    const made: Ball = {
      ...ball,
      speed: new Vector3(),
      turn: new Quaternion().random(),
      spin: new Vector3(),
      home: null,
      size: drop ? 0.01 : 1,
      asleep: !drop,
    };
    this.balls[this.balls.length] = made;
    return made;
  }

  /** Everything loose jumps, the nearer to `x` the higher. */
  jolt(x: number, up: number, away = 0): void {
    for (const b of this.balls) {
      if (b.home) continue;
      const gap = b.at.x - x;
      const near = 1 / (1 + gap * gap * 0.35);
      b.speed.y += up * near * (0.7 + Math.random() * 0.6);
      b.speed.x += (Math.sign(gap) || 1) * away * near * (0.6 + Math.random() * 0.8);
      b.speed.z += (Math.random() - 0.4) * away * 0.7;
      b.asleep = false;
    }
  }

  keepOnly(keep: (ball: Ball) => boolean): void {
    const kept = this.balls.filter(keep);
    this.balls.splice(0, this.balls.length, ...kept);
  }

  get awake(): boolean {
    return this.balls.some((b) => !b.asleep);
  }

  update(dt: number, bumpers: readonly Bumper[]): void {
    const steps = Math.max(1, Math.ceil(dt / 0.009));
    for (let s = 0; s < steps; s++) this.step(dt / steps, bumpers);
    this.write();
  }

  private step(h: number, bumpers: readonly Bumper[]): void {
    const { balls, bounds, v } = this;
    for (const b of balls) {
      if (b.size < 1) b.size = Math.min(1, b.size + h * 3.2);
      if (b.asleep) continue;
      const r = b.radius * b.size;
      if (b.home) {
        // Drawn home on a soft spring, and it settles there.
        v.subVectors(b.home, b.at);
        b.speed.addScaledVector(v, 46 * h).multiplyScalar(Math.max(0, 1 - 9 * h));
        if (v.lengthSq() < 1e-5 && b.speed.lengthSq() < 1e-4 && b.size >= 1) b.asleep = true;
      } else {
        b.speed.y -= 9 * h;
      }
      b.at.addScaledVector(b.speed, h);
      if (b.home) {
        b.spin.set(b.speed.z, 0, -b.speed.x).divideScalar(b.radius);
        this.roll(b, h);
        continue;
      }
      if (b.at.y < r * 0.92) {
        b.at.y = r * 0.92;
        if (b.speed.y < -0.5) {
          this.onKnock(-b.speed.y);
          b.speed.y *= -0.42;
        } else b.speed.y = 0;
        const grip = Math.max(0, 1 - 1.5 * h);
        b.speed.x *= grip;
        b.speed.z *= grip;
        b.spin.set(b.speed.z / r, b.spin.y * grip, -b.speed.x / r);
      }
      const edge = (bounds.eye - b.at.z) * bounds.slope - r;
      if (Math.abs(b.at.x) > edge) {
        b.at.x = Math.sign(b.at.x) * edge;
        b.speed.x *= -0.55;
      }
      if (b.at.z > bounds.near - r) {
        b.at.z = bounds.near - r;
        b.speed.z *= -0.5;
      }
      if (b.at.z < bounds.far + r) {
        b.at.z = bounds.far + r;
        b.speed.z *= -0.5;
      }
      for (const [x, y, z, br] of bumpers) {
        v.set(b.at.x - x, b.at.y - y, b.at.z - z);
        const gap = v.length() - r - br;
        if (gap >= 0) continue;
        v.normalize();
        b.at.addScaledVector(v, -gap);
        const into = b.speed.dot(v);
        if (into < 0) {
          b.speed.addScaledVector(v, -1.45 * into);
          this.onKnock(-into);
        }
      }
      this.roll(b, h);
      const still = b.at.y <= r * 0.93 && b.speed.lengthSq() < 0.0012 && b.size >= 1;
      if (still) {
        b.asleep = true;
        b.speed.set(0, 0, 0);
      }
    }
    for (let i = 0; i < balls.length; i++) for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i], b = balls[j];
      if (a.home || b.home || (a.asleep && b.asleep)) continue;
      v.subVectors(b.at, a.at);
      const reach = (a.radius * a.size + b.radius * b.size) * 0.94;
      const d2 = v.lengthSq();
      if (d2 >= reach * reach || d2 < 1e-8) continue;
      const d = Math.sqrt(d2);
      v.divideScalar(d);
      const ma = a.radius ** 3, mb = b.radius ** 3, all = ma + mb;
      a.at.addScaledVector(v, -(reach - d) * (mb / all));
      b.at.addScaledVector(v, (reach - d) * (ma / all));
      const into = (b.speed.x - a.speed.x) * v.x + (b.speed.y - a.speed.y) * v.y + (b.speed.z - a.speed.z) * v.z;
      if (into < 0) {
        a.speed.addScaledVector(v, 1.4 * into * (mb / all));
        b.speed.addScaledVector(v, -1.4 * into * (ma / all));
        if (into < -0.15) a.asleep = b.asleep = false;
        this.onKnock(-into);
      }
    }
  }

  private roll(b: Ball, h: number): void {
    const w = b.spin.length();
    if (w < 1e-4) return;
    this.q.setFromAxisAngle(this.v.copy(b.spin).divideScalar(w), w * h);
    b.turn.premultiply(this.q).normalize();
  }

  private write(): void {
    const { data, capacity, balls } = this;
    const shade = this.shadowAt.array as Float32Array;
    for (let i = 0; i < capacity; i++) {
      const b = balls[i];
      if (!b) {
        data[i * 4 + 3] = 0;
        shade[i * 4 + 3] = 0;
        continue;
      }
      const r = b.radius * (b.size < 1 ? 1 - (1 - b.size) ** 3 : 1);
      data.set([b.at.x, b.at.y, b.at.z, r], i * 4);
      data.set([b.turn.x, b.turn.y, b.turn.z, b.turn.w], (capacity + i) * 4);
      data.set([b.color.r, b.color.g, b.color.b, 1], (capacity * 2 + i) * 4);
      shade.set([b.at.x, clamp(b.at.y - r, 0, 6), b.at.z, r], i * 4);
    }
    // Only as much wool is drawn as there are balls to wear it.
    (this.hair.geometry as InstancedBufferGeometry).instanceCount = balls.length * this.perBall;
    (this.core.geometry as InstancedBufferGeometry).instanceCount = balls.length;
    this.texture.needsUpdate = true;
    this.shadowAt.needsUpdate = true;
  }

  dispose(): void {
    for (const m of [this.hair, this.core, this.shadows]) {
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
    this.texture.dispose();
  }
}
