/** Shared by every backdrop. `at` runs from 0 to 1 across the screen. */
export const COMMON = /* glsl */ `
  uniform float time, aspect, flash, burst;
  uniform vec2 wave;
  varying vec2 at;
  float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float sum = 0.0, size = 0.5;
    for (int i = 0; i < 5; i++) { sum += size * noise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; size *= 0.5; }
    return sum;
  }
  vec3 heat(float h) {
    vec3 c = mix(vec3(0.0), vec3(0.28, 0.012, 0.0), smoothstep(0.0, 0.3, h));
    c = mix(c, vec3(0.85, 0.11, 0.008), smoothstep(0.22, 0.5, h));
    c = mix(c, vec3(1.15, 0.42, 0.04), smoothstep(0.48, 0.78, h));
    return mix(c, vec3(1.35, 0.95, 0.32), smoothstep(0.78, 1.15, h));
  }
  float bolt(vec2 p, float seed) {
    float x = (hash(vec2(seed, 1.0)) - 0.5) * aspect * 1.4;
    float path = x + (fbm(vec2(p.y * 2.2 + seed * 7.0, seed)) - 0.5) * 0.9 + (noise(vec2(p.y * 14.0, seed * 3.0)) - 0.5) * 0.09;
    return 0.0035 / (abs(p.x - path) + 0.003);
  }
`;

export const FLAT = /* glsl */ `varying vec2 at; void main() { at = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;
