import {
  AddEquation, CustomBlending, HalfFloatType, LinearFilter, Mesh, OneFactor, OrthographicCamera, PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, Vector2, Vector3, WebGLRenderTarget,
} from "three";

const QUAD = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const quad = (fragmentShader, uniforms, extra = {}) => new ShaderMaterial({ vertexShader: QUAD, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });

/**
 * A film camera. Every frame is many pictures on top of each other: while the shutter is open time
 * moves on, and each picture is taken from another spot on the glass. That is where the motion blur
 * and the soft focus come from. Then the light is developed: glow, tone, grain.
 */
export class Lens {
  constructor(renderer, scale = 1) {
    /** Not part of the world: left alone when a shot starts again. */
    this.keep = true;
    this.renderer = renderer;
    this.scale = scale;
    this.size = new Vector2();
    this.scene = new Scene();
    this.camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.mesh = new Mesh(new PlaneGeometry(2, 2));
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.add = quad(/* glsl */ `uniform sampler2D tMap; uniform float uShare; varying vec2 vUv;
      void main() { gl_FragColor = vec4(min(texture2D(tMap, vUv).rgb, vec3(9.0)) * uShare, 1.0); }`,
    { tMap: { value: null }, uShare: { value: 1 } }, { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true });
    this.bright = quad(/* glsl */ `uniform sampler2D tMap; uniform float uFrom; varying vec2 vUv;
      void main() { vec3 c = texture2D(tMap, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(uFrom, uFrom + 0.9, l), 1.0); }`,
    { tMap: { value: null }, uFrom: { value: 0.9 } });
    this.blur = quad(/* glsl */ `uniform sampler2D tMap; uniform vec2 uStep; varying vec2 vUv;
      void main() { vec3 c = vec3(0.0); float all = 0.0;
        for (int i = -6; i <= 6; i++) { float w = exp(-float(i * i) / 12.0); c += texture2D(tMap, vUv + uStep * float(i)).rgb * w; all += w; }
        gl_FragColor = vec4(c / all, 1.0); }`,
    { tMap: { value: null }, uStep: { value: new Vector2() } });
    this.develop = quad(/* glsl */ `
      uniform sampler2D tMap, tB0, tB1, tB2, tB3;
      uniform vec2 uSize, uZoomAt;
      uniform float uExposure, uGlow, uVignette, uGrain, uTime, uSat, uZoom, uFade, uFringe, uFlash;
      uniform vec3 uTint, uFadeTo;
      varying vec2 vUv;
      float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
      // The same curve the app uses, so Busu Busu keeps its colours.
      vec3 neutral(vec3 c) {
        float x = min(c.r, min(c.g, c.b));
        float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
        c -= offset;
        float peak = max(c.r, max(c.g, c.b));
        if (peak < 0.76) return c;
        float d = 1.0 - 0.76;
        float top = 1.0 - d * d / (peak + d - 0.76);
        c *= top / peak;
        float g = 1.0 - 1.0 / (0.15 * (peak - top) + 1.0);
        return mix(c, vec3(top), g);
      }
      vec3 srgb(vec3 c) { return mix(12.92 * c, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      void main() {
        vec2 uv = uZoomAt + (vUv - uZoomAt) / uZoom;
        vec2 from = vUv - 0.5;
        vec2 fringe = from * dot(from, from) * uFringe;
        vec3 c = vec3(texture2D(tMap, uv + fringe).r, texture2D(tMap, uv).g, texture2D(tMap, uv - fringe).b);
        vec3 glow = texture2D(tB0, uv).rgb * 0.35 + texture2D(tB1, uv).rgb * 0.3 + texture2D(tB2, uv).rgb * 0.2 + texture2D(tB3, uv).rgb * 0.15;
        c = (c + glow * uGlow) * uExposure * uTint;
        vec2 oval = from * vec2(min(uSize.x / uSize.y, 1.35), min(uSize.y / uSize.x, 1.35));
        c *= mix(1.0, smoothstep(1.05, 0.25, length(oval)), uVignette);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = max(mix(vec3(l), c, uSat), 0.0);
        c += uFlash;
        c = srgb(neutral(c));
        c = mix(c, uFadeTo, uFade);
        float n = hash(vec3(gl_FragCoord.xy, floor(uTime * 30.0) + 3.0)) + hash(vec3(gl_FragCoord.yx + 17.0, floor(uTime * 30.0) + 9.0)) - 1.0;
        c += n * (uGrain * (1.0 - 0.6 * l) + 1.0 / 255.0);
        gl_FragColor = vec4(c, 1.0);
      }`,
    {
      tMap: { value: null }, tB0: { value: null }, tB1: { value: null }, tB2: { value: null }, tB3: { value: null }, uSize: { value: new Vector2() }, uZoomAt: { value: new Vector2(0.5, 0.5) },
      uExposure: { value: 1 }, uGlow: { value: 0 }, uVignette: { value: 0 }, uGrain: { value: 0 }, uTime: { value: 0 }, uSat: { value: 1 }, uZoom: { value: 1 }, uFade: { value: 0 }, uFringe: { value: 0 }, uFlash: { value: 0 },
      uTint: { value: new Vector3(1, 1, 1) }, uFadeTo: { value: new Vector3() },
    });
    this.right = new Vector3();
    this.up = new Vector3();
  }

  fit() {
    const { renderer, size, scale } = this;
    const was = size.clone();
    renderer.getDrawingBufferSize(size);
    if (was.equals(size) && this.one) return;
    for (const t of [this.one, this.sum, ...(this.glows ?? []).flat()]) t?.dispose();
    const w = Math.round(size.x * scale);
    const h = Math.round(size.y * scale);
    const target = (x, y, depthBuffer = false) => new WebGLRenderTarget(x, y, { type: HalfFloatType, format: RGBAFormat, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer });
    this.one = target(w, h, true);
    this.sum = target(w, h);
    this.glows = [4, 8, 16, 32].map((d) => [target(Math.ceil(w / d), Math.ceil(h / d)), target(Math.ceil(w / d), Math.ceil(h / d))]);
  }

  pass(material, to) {
    this.mesh.material = material;
    this.renderer.setRenderTarget(to);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * `tick(k)` moves the world to where it is for picture k of `count`, and returns the scene and its
   * camera, with how far off it is sharp and how wide open the glass is, in metres.
   */
  expose(count, tick, look, time) {
    const { renderer } = this;
    this.fit();
    const auto = renderer.autoClear;
    renderer.autoClear = true;
    renderer.setRenderTarget(this.sum);
    renderer.clear();
    for (let k = 0; k < count; k++) {
      const { scene, camera, focus = 10, aperture = 0 } = tick(k);
      // Spread evenly over a disc, and evenly over a pixel.
      const j = (k * 7) % count;
      const r = Math.sqrt((j + 0.5) / count) * aperture;
      const a = j * 2.399963;
      const ox = Math.cos(a) * r;
      const oy = Math.sin(a) * r;
      const jx = ((k * 0.7548776662 + 0.5) % 1) - 0.5;
      const jy = ((k * 0.5698402909 + 0.5) % 1) - 0.5;
      const m = camera.projectionMatrix.elements;
      const keep = [m[8], m[9]];
      const at = camera.position.clone();
      this.right.setFromMatrixColumn(camera.matrixWorld, 0);
      this.up.setFromMatrixColumn(camera.matrixWorld, 1);
      camera.position.addScaledVector(this.right, ox).addScaledVector(this.up, oy);
      m[8] += -(m[0] * ox) / focus + (jx * 2) / this.one.width;
      m[9] += -(m[5] * oy) / focus + (jy * 2) / this.one.height;
      camera.updateMatrixWorld();
      renderer.setRenderTarget(this.one);
      renderer.render(scene, camera);
      [m[8], m[9]] = keep;
      camera.position.copy(at);
      camera.updateMatrixWorld();
      renderer.autoClear = false;
      this.add.uniforms.tMap.value = this.one.texture;
      this.add.uniforms.uShare.value = 1 / count;
      this.pass(this.add, this.sum);
      renderer.autoClear = true;
    }
    let from = this.sum.texture;
    this.bright.uniforms.uFrom.value = look.glowFrom ?? 0.9;
    for (const [a, b] of this.glows) {
      const first = from === this.sum.texture;
      this.bright.uniforms.tMap.value = from;
      if (!first) this.bright.uniforms.uFrom.value = -1;
      this.pass(this.bright, a);
      for (let i = 0; i < 2; i++) {
        this.blur.uniforms.tMap.value = a.texture;
        this.blur.uniforms.uStep.value.set(1 / a.width, 0);
        this.pass(this.blur, b);
        this.blur.uniforms.tMap.value = b.texture;
        this.blur.uniforms.uStep.value.set(0, 1 / a.height);
        this.pass(this.blur, a);
      }
      from = a.texture;
    }
    const u = this.develop.uniforms;
    u.tMap.value = this.sum.texture;
    this.glows.forEach(([a], i) => (u[`tB${i}`].value = a.texture));
    u.uSize.value.copy(this.size);
    u.uExposure.value = look.exposure ?? 1;
    u.uGlow.value = look.glow ?? 0.5;
    u.uVignette.value = look.vignette ?? 0.3;
    u.uGrain.value = look.grain ?? 0.016;
    u.uSat.value = look.sat ?? 1;
    u.uZoom.value = look.zoom ?? 1;
    u.uZoomAt.value.set(...(look.zoomAt ?? [0.5, 0.5]));
    u.uFade.value = look.fade ?? 0;
    u.uFadeTo.value.set(...(look.fadeTo ?? [0, 0, 0]));
    u.uFringe.value = look.fringe ?? 0.006;
    u.uFlash.value = look.flash ?? 0;
    u.uTint.value.set(...(look.tint ?? [1, 1, 1]));
    u.uTime.value = time;
    this.pass(this.develop, null);
    renderer.autoClear = auto;
  }
}
