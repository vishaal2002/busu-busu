import { BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial, Vector2, Vector3, type IUniform } from "three";
import { coatGeometry, emptyCoat, furUniforms, gatherLocks, newHair, plant, strandMaterial, type FurUniforms } from "./fur";
import { LIGHT_GLSL, type Light } from "./light";
import { bell, seeded, smooth } from "./math";

const FLOOR_VERTEX = /* glsl */ `
varying vec3 vWorld, vN;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  vN = normal;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`;

const FLOOR_FRAGMENT = /* glsl */ `
#include <common>
${LIGHT_GLSL}
uniform vec3 uPaint, uPool;
uniform vec2 uWordAt;   // where the numeral stands, and half its width
uniform float uDim;
varying vec3 vWorld, vN;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main() {
  vec3 n = normalize(vN);
  vec2 cover = shelter(vWorld + n * 0.01, n);
  float shade = cover.x;
  float open = cover.y;
  // A single soft lamp on the middle of the set; the corners fall away.
  vec2 from = vec2(vWorld.x * 0.75 - 0.2, (vWorld.y - 1.1) * 0.8 + vWorld.z * 0.35);
  float lamp = exp(-dot(from, from) * 0.13);
  vec3 color = mix(uPaint, uPool, lamp);
  // The numeral is a long soft box as far as the floor is concerned.
  vec2 box = vec2(max(abs(vWorld.x - uWordAt.x - max(-1.15 - vWorld.z, 0.0) * 0.45) - uWordAt.y, 0.0), 0.0);
  float under = exp(-pow((vWorld.z + 1.12) / 0.34, 2.0)) * n.y;
  float wall = smoothstep(-1.2, -2.2, vWorld.z) * smoothstep(3.0, 1.2, vWorld.y) * 0.3;
  float word = exp(-box.x * box.x * 9.0) * max(under * 0.55, wall);
  float dark = (1.0 - shade) * 0.58 * mix(0.35, 1.0, n.y) + (1.0 - open) * 0.62 + word;
  color *= mix(vec3(1.0), uPaint * 0.55 + 0.02, clamp(dark, 0.0, 1.0));
  color *= uDim;
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Hide the banding a smooth wall would otherwise show.
  gl_FragColor.rgb += (hash(gl_FragCoord.xy) - 0.5) / 160.0;
}
`;

/** Seamless studio paper: a floor that curves up into a wall. */
function paperGeometry(): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const index: number[] = [];
  const profile: [number, number, number, number][] = [[30, 0, 1, 0], [2, 0, 1, 0], [-1.6, 0, 1, 0]];
  const radius = 1.7;
  for (let i = 1; i <= 16; i++) {
    const a = (i / 16) * (Math.PI / 2);
    profile.push([-1.6 - Math.sin(a) * radius, radius - Math.cos(a) * radius, Math.cos(a), Math.sin(a)]);
  }
  profile.push([-3.3, 30, 0, 1]);
  profile.forEach(([z, y, ny, nz], r) => {
    for (const x of [-16, 16]) {
      positions.push(x, y, z);
      normals.push(0, ny, nz);
    }
    if (r > 0) {
      const a = (r - 1) * 2;
      index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(new Float32Array(positions), 3));
  g.setAttribute("normal", new BufferAttribute(new Float32Array(normals), 3));
  g.setIndex(index);
  return g;
}

export const RUG_RADIUS = 1.22;

/** The studio: painted paper and a round shag rug. */
export class Room extends Group {
  readonly paint = { value: new Color() };
  readonly pool = { value: new Color() };
  readonly word = { value: new Vector2() };
  readonly dim = { value: 1 };
  readonly rug: Mesh;
  readonly rugFur: FurUniforms;
  private readonly paper: Mesh;

  constructor(light: Light, density = 1) {
    super();
    const uniforms = { ...light, uSelf: { value: new Vector2(-1, -1) }, uPaint: this.paint, uPool: this.pool, uWordAt: this.word, uDim: this.dim };
    this.paper = new Mesh(paperGeometry(), new ShaderMaterial({
      uniforms: uniforms as unknown as Record<string, IUniform>,
      vertexShader: FLOOR_VERTEX,
      fragmentShader: FLOOR_FRAGMENT,
      side: DoubleSide,
    }));
    this.paper.frustumCulled = false;

    const rand = seeded(9);
    const count = Math.round(30000 * density);
    const coat = emptyCoat(count);
    const clumps = new Float32Array(count);
    const hair = newHair();
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2;
      const wob = 1 + 0.025 * Math.sin(a * 5 + 1) + 0.015 * Math.sin(a * 9);
      const r = Math.sqrt(rand()) * RUG_RADIUS * wob;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;
      hair.length = 0.17 * (0.7 + 0.5 * rand()) * (1 - 0.35 * bell((r - RUG_RADIUS) / 0.07));
      hair.width = 0.0095 / Math.sqrt(density);
      const swirl = Math.sin(x * 3.1 + 1.3) * Math.cos(z * 2.7);
      const edge = smooth(0.7, 1, r / RUG_RADIUS);
      hair.comb = [Math.cos(a) * edge * 0.9 + swirl * 0.7 + (rand() - 0.5) * 0.5, 0, Math.sin(a) * edge * 0.9 + 0.35 + (rand() - 0.5) * 0.5];
      hair.clump = 0.3 + rand() * 0.35;
      hair.curl = 0.03;
      // Two woven rings.
      const ring = Math.max(smooth(0.05, 0.03, Math.abs(r - 0.98)), smooth(0.03, 0.015, Math.abs(r - 0.84)));
      hair.color.setRGB(1, 1, 1).multiplyScalar(1 - 0.55 * ring);
      plant(coat, clumps, i, [x, 0.02, z], [0, 1, 0], hair, rand);
    }
    gatherLocks(coat, clumps, Math.round(count / 26), rand);
    this.rugFur = furUniforms(light);
    this.rugFur.uSheen.value = 0.08;
    this.rugFur.uWind.value = 0.02;
    this.rug = new Mesh(coatGeometry(coat, 3), strandMaterial(this.rugFur));
    this.rug.frustumCulled = false;
    this.add(this.paper, this.rug);
  }

  /** A hand, or a foot, in the shag. */
  brush(at: Vector3, move: Vector3, strength: number): void {
    this.rugFur.uTouch.value.set(at.x - this.rug.position.x, 0.05, at.z - this.rug.position.z, strength > 0.01 ? 0.28 : 0);
    this.rugFur.uStroke.value.set(move.x, 0, move.z, strength);
  }

  dispose(): void {
    for (const m of [this.paper, this.rug]) {
      m.geometry.dispose();
      (m.material as ShaderMaterial).dispose();
    }
  }
}
