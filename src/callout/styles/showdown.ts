import { CanvasTexture, Color, Group, MeshBasicMaterial, Sprite, SpriteMaterial, SRGBColorSpace } from "three";
import { dragons, sparks, tileBurst } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";

const BACKDROP = /* glsl */ `
  uniform float power, boil, lightning;
  void main() {
    vec2 p = vec2((at.x - 0.5) * aspect, at.y - 0.5), c = p - vec2(0.0, 0.14);
    float far = length(c), angle = atan(c.y, c.x);
    float grain = fbm(p * 5.0) * 0.12;
    vec3 ink = vec3(0.012, 0.01, 0.014), paper = vec3(0.92, 0.88, 0.8), blood = vec3(0.62, 0.012, 0.02);
    vec3 light = mix(paper * 0.55, blood * 1.5, smoothstep(0.15, 0.45, power * burst));
    vec3 color = mix(light, ink, smoothstep(0.05, 0.85 + 0.2 * burst, far + grain));
    // Printed dots, denser towards the dark.
    vec2 d = mat2(0.707, 0.707, -0.707, 0.707) * p * 62.0;
    float dots = smoothstep(0.02, 0.1, length(fract(d) - 0.5) - 0.62 * smoothstep(0.1, 0.8, far));
    color *= mix(0.35, 1.0, dots);
    // Speed lines, redrawn a couple of times a second like the frames of a cheap cartoon.
    float frame = floor(time * boil);
    for (int i = 0; i < 2; i++) {
      float many = i == 0 ? 70.0 : 170.0;
      float slot = floor((angle / 6.2832 + 0.5) * many);
      float from = 0.2 + 0.4 * hash(vec2(slot, frame + float(i) * 5.0)) - 0.12 * power * burst;
      float thin = abs(fract((angle / 6.2832 + 0.5) * many) - 0.5) * 2.0;
      float line = step(0.35, hash(vec2(slot, frame + 31.0))) * smoothstep(0.0, 0.25, (far - from) * 1.6 - thin * 0.4);
      color = mix(color, i == 0 ? ink : mix(ink, paper, step(0.72, power)), line * (0.45 + 0.5 * burst));
    }
    // A brush stroke of ink behind the word.
    float stroke = smoothstep(0.02, -0.02, abs(c.y + c.x * 0.16) - (0.15 + 0.05 * power) * smoothstep(-0.1, 0.35, burst) + (fbm(vec2(c.x * 3.0, c.y * 30.0)) - 0.5) * 0.09);
    color = mix(color, ink, stroke * 0.94);
    if (lightning > 0.0) {
      float beat = floor(time * 1.6);
      float on = step(0.3, hash(vec2(beat, 9.0))) * exp(-fract(time * 1.6) * 4.0) * burst;
      color += vec3(1.3, 1.25, 1.1) * (bolt(p, beat + 0.3) + bolt(p, beat + 5.7)) * on * 1.6 * lightning;
    }
    float edge = (far - wave.x) / (0.01 + wave.x * 0.04);
    color += paper * exp(-edge * edge) * wave.y * 0.8;
    color = mix(color, paper, flash * 0.6);
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** The uneasy murmur that fills the room before a big hand, in the manga tradition. */
function murmurs(count: number): Actor {
  const object = new Group();
  const all = Array.from({ length: count }, (_, index) => {
    const board = Object.assign(document.createElement("canvas"), { width: 512, height: 192 });
    const pen = board.getContext("2d")!;
    pen.font = "italic 900 120px 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK JP', serif";
    pen.textAlign = "center";
    pen.textBaseline = "middle";
    pen.lineWidth = 18;
    pen.lineJoin = "round";
    pen.strokeStyle = "#050505";
    pen.fillStyle = "#f4efe2";
    const text = index % 3 === 2 ? "ざわ" : "ざわ…";
    pen.strokeText(text, 256, 96);
    pen.fillText(text, 256, 96);
    const map = new CanvasTexture(board);
    map.colorSpace = SRGBColorSpace;
    const sprite = new Sprite(new SpriteMaterial({ map, transparent: true, depthWrite: false }));
    object.add(sprite);
    return { sprite, map, x: (index % 2 ? 1 : -1) * (0.35 + Math.random() * 0.4), y: 0.75 - (index / count) * 1.6, at: index * 0.35, size: 0.6 + Math.random() * 0.7 };
  });
  return {
    object,
    frame(time, _step, _burst, ended, view) {
      for (const { sprite, x, y, at, size } of all) {
        const age = (time - at - 0.4) % 4;
        const seen = time < at + 0.4 ? 0 : Math.min(1, age * 3) * Math.min(1, Math.max(0, 3.4 - age) * 1.5);
        // The room goes quiet when the hand is counted.
        sprite.material.opacity = seen * (ended > 0 ? Math.max(0, 1 - ended * 3) : 0.85);
        sprite.position.set(x * view.halfWidth + Math.sin(time * 9 + at) * 0.012, y * view.halfHeight + age * 0.04, -0.4);
        const wide = size * Math.min(1.1, view.halfWidth);
        sprite.scale.set(wide, wide * 0.375, 1);
        sprite.material.rotation = x * 0.25;
      }
    },
  };
}

/** Ink, blood red and lightning, after the great mahjong manga. */
export const showdown: MakeStyle = ({ tier, calm, face, winds }) => ({
  backdrop: BACKDROP,
  uniforms: { power: { value: tier / 6 }, boil: { value: calm ? 0 : 2.5 }, lightning: { value: tier >= 2 && !calm ? 0.6 + tier * 0.1 : 0 } },
  letters: [new MeshBasicMaterial({ color: new Color(0.96, 0.92, 0.84) }), new MeshBasicMaterial({ color: tier >= 1 ? 0xa00810 : 0x222222 })],
  warm: 0xff2010, warmth: 0.5, bloom: 0.12 + tier * 0.04, shake: 0.06 + tier * 0.07,
  cast: [
    murmurs(5 + tier),
    sparks(tier * 60, new Color(0xff3018), 0),
    ...(tier >= 3 ? [tileBurst(face, tier * 14, false)] : []),
    ...(tier === 6 ? [dragons(winds ?? [0x9a0a10, 0xd9d2c2])] : []),
  ],
});
