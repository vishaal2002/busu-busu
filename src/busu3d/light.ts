import { Color, Vector3, Vector4 } from "three";

/**
 * One lighting rig for everything on the set. There is no shadow map: the
 * character is described to every shader as a handful of soft spheres, which
 * gives film-soft shadows for a fraction of the cost and never shimmers.
 */
export const OCCLUDERS = 13;

/** Each stage needs its own rig: two canvases never share uniforms. */
export function createLight() {
  return {
    uTime: { value: 0 },
    uKeyDir: { value: new Vector3(-0.5, 0.74, 0.62).normalize() },
    uKeyColor: { value: new Color(1, 1, 1) },
    uSkyColor: { value: new Color(1, 1, 1) },
    uGroundColor: { value: new Color(1, 1, 1) },
    uRimDir: { value: new Vector3(0.72, 0.42, -0.62).normalize() },
    uRimColor: { value: new Color(1, 1, 1) },
    uOcc: { value: Array.from({ length: OCCLUDERS }, () => new Vector4(0, -99, 0, 0)) },
  };
}
export type Light = ReturnType<typeof createLight>;

export const LIGHT_GLSL = /* glsl */ `
#define OCCLUDERS ${OCCLUDERS}
uniform float uTime;
uniform vec3 uKeyDir, uKeyColor, uSkyColor, uGroundColor, uRimDir, uRimColor;
uniform vec4 uOcc[OCCLUDERS];
uniform vec2 uSelf;

// x: how much of the lamp gets here. y: how much of the sky does.
vec2 shelter(vec3 p, vec3 n) {
  vec2 lit = vec2(1.0);
  for (int i = 0; i < OCCLUDERS; i++) {
    if (float(i) >= uSelf.x && float(i) < uSelf.y) continue;
    float r = uOcc[i].w;
    vec3 d = uOcc[i].xyz - p;
    float far2 = dot(d, d);
    float along = dot(d, uKeyDir);
    if (along > -0.2 * r) {
      float off = sqrt(max(far2 - along * along, 0.0));
      float soft = 0.22 * r + 0.2 * max(along, 0.0);
      lit.x *= 1.0 - 0.92 * (1.0 - smoothstep(r - soft, r + soft, off)) * smoothstep(-0.2 * r, 0.7 * r, along);
    }
    lit.y *= 1.0 - 0.85 * min(r * r / max(far2, 1e-4), 1.0) * clamp(dot(n, d) * inversesqrt(max(far2, 1e-6)) * 0.6 + 0.4, 0.0, 1.0);
  }
  return lit;
}
float keyShadow(vec3 p) { return shelter(p, uKeyDir).x; }
`;
