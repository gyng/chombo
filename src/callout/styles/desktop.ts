import {
  DynamicDrawUsage, Group, InstancedMesh, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, PlaneGeometry,
} from "three";
import type { Texture } from "three";
import { drawn } from "../actors";
import type { Actor } from "../actors";
import type { MakeStyle } from "../stage";
import font from "../letters/dots.json";

const BACKDROP = /* glsl */ `
  void main() {
    // A desktop from when screens were deep. A dithered wave rolls over it as the win lands.
    vec2 grid = floor(vec2(at.x * aspect, at.y) * 150.0);
    float order = fract(dot(mod(grid, 2.0), vec2(0.5, 0.25)) + dot(mod(floor(grid / 2.0), 2.0), vec2(0.125, 0.0625)));
    float roll = 0.5 + 0.5 * sin(at.x * 5.0 + at.y * 9.0 - time * 1.6);
    vec3 color = mix(vec3(0.0, 0.215, 0.215), vec3(0.0, 0.13, 0.34), step(order, roll * burst * 0.9));
    color += vec3(1.0) * flash * 0.4;
    color *= 0.93 + 0.07 * sin(at.y * 900.0);
    gl_FragColor = vec4(color, 1.0);
  }
`;

/** A gray slab, lit from the top left like everything was in 1995. */
function slab(pen: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, sunk = false) {
  pen.fillStyle = "#c3c3c3"; pen.fillRect(x, y, w, h);
  pen.fillStyle = sunk ? "#555" : "#fff"; pen.fillRect(x, y, w, 3); pen.fillRect(x, y, 3, h);
  pen.fillStyle = sunk ? "#fff" : "#555"; pen.fillRect(x, y + h - 3, w, 3); pen.fillRect(x + w - 3, y, 3, h);
}
const FONT = "'Noto Sans', 'Arial', sans-serif";

function popUp(title: string, message: string): Texture {
  return drawn(420, 210, (pen) => {
    slab(pen, 0, 0, 420, 210);
    const bar = pen.createLinearGradient(0, 0, 420, 0);
    bar.addColorStop(0, "#10107a"); bar.addColorStop(1, "#3c8ad8");
    pen.fillStyle = bar; pen.fillRect(7, 7, 406, 36);
    pen.fillStyle = "#fff"; pen.font = `bold 21px ${FONT}`; pen.fillText(title, 16, 33);
    slab(pen, 379, 11, 29, 27);
    pen.fillStyle = "#000"; pen.font = `bold 21px ${FONT}`; pen.fillText("×", 387, 32);
    pen.fillStyle = "#e02020"; pen.beginPath(); pen.arc(56, 93, 27, 0, 7); pen.fill();
    pen.fillStyle = "#fff"; pen.font = `bold 38px ${FONT}`; pen.textAlign = "center"; pen.fillText("!", 56, 107);
    pen.textAlign = "left"; pen.fillStyle = "#000"; pen.font = `23px ${FONT}`; pen.fillText(message, 98, 101);
    slab(pen, 155, 146, 110, 44);
    pen.textAlign = "center"; pen.font = `22px ${FONT}`; pen.fillText("OK", 210, 176);
  });
}
const MESSAGES = [["mahjong.exe", "You have won."], ["Warning", "Too many points."], ["Scores", "Out of zeros."], ["Printer", "Printing money…"], ["Error 32000", "Keep winning?"]] as const;

const STAMPS = 1500;

/** The winning tile bounces about and leaves itself everywhere, as cards once did. */
function cascade(face: Texture, tier: number, calm: boolean): Actor {
  const object = new Group();
  // Drawn as a flat picture with an outline, or the trail would be a blur.
  const card = drawn(150, 200, (pen) => {
    pen.fillStyle = "#1a1a1a"; pen.beginPath(); pen.roundRect(0, 0, 150, 200, 14); pen.fill();
    pen.fillStyle = "#fffdf4"; pen.beginPath(); pen.roundRect(4, 4, 142, 192, 11); pen.fill();
  });
  const paint = () => {
    const image = face.image as CanvasImageSource | undefined;
    const pen = (card.image as HTMLCanvasElement).getContext("2d")!;
    if (!image || !("width" in image) || !image.width) return;
    pen.drawImage(image, 9, 9, 132, 182);
    card.needsUpdate = true;
  };
  const stamps = new InstancedMesh(new PlaneGeometry(0.75, 1), new MeshBasicMaterial({ map: card, transparent: true, alphaTest: 0.5 }), STAMPS);
  stamps.instanceMatrix.setUsage(DynamicDrawUsage);
  stamps.frustumCulled = false;
  stamps.count = 0;
  object.add(stamps);
  const poser = new Object3D();
  let used = 0;
  const stamp = (x: number, y: number, size: number) => {
    // Later ones lie on top, also once the first are being used again.
    poser.position.set(x, y, -1.6 + used * 0.00004);
    poser.scale.setScalar(size);
    poser.updateMatrix();
    stamps.setMatrixAt(used % STAMPS, poser.matrix);
    used++;
    stamps.count = Math.min(STAMPS, used);
    stamps.instanceMatrix.needsUpdate = true;
  };
  const windows = Array.from({ length: tier < 2 ? 1 : tier * 4 }, (_, i) => {
    const [title, message] = MESSAGES[Math.floor(i / 4) % MESSAGES.length]!;
    const pane = new Mesh(new PlaneGeometry(1.5, 0.75), new MeshBasicMaterial({ map: popUp(title, message), transparent: true }));
    pane.visible = false;
    object.add(pane);
    return pane;
  });
  const taskbar = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({ map: drawn(780, 80, (pen) => {
    slab(pen, 0, 0, 780, 80);
    slab(pen, 10, 12, 150, 56);
    pen.fillStyle = "#000"; pen.font = `bold 30px ${FONT}`; pen.fillText("Tiles", 68, 51);
    pen.fillStyle = "#0a8a3a"; pen.fillRect(24, 24, 28, 34); pen.fillStyle = "#fff"; pen.fillRect(24, 24, 28, 26);
    pen.fillStyle = "#d01818"; pen.fillRect(36, 28, 4, 18); pen.fillRect(29, 32, 18, 9);
    slab(pen, 630, 12, 140, 56, true);
    pen.fillStyle = "#000"; pen.font = `28px ${FONT}`; pen.textAlign = "center"; pen.fillText("3:20 AM", 700, 50);
  }) }));
  object.add(taskbar);

  const flying: { x: number; y: number; vx: number; vy: number }[] = [];
  let clock = 0, launch = 0, painted = false;
  return {
    object,
    frame(time, step, _burst, ended, view) {
      if (!painted && time > 0.3) { painted = true; paint(); }
      // Further back than the letters, so there is a little more room.
      const wide = view.halfWidth * 1.27, high = view.halfHeight * 1.27, tall = Math.min(0.2, wide * 0.2), size = Math.min(0.62, wide * 0.42);
      taskbar.scale.set(wide * 2, tall, 1);
      taskbar.position.set(0, -high + tall / 2, -1.5);
      const since = ended;
      launch -= step;
      if (since > 0 && launch <= 0 && flying.length < 1 + tier) {
        launch = Math.max(0.35, 1.1 - tier * 0.12);
        const way = Math.random() < 0.5 ? -1 : 1;
        flying.push({ x: -way * wide * (0.2 + Math.random() * 0.6), y: high * (0.75 + Math.random() * 0.2), vx: way * (0.5 + Math.random() * 1.1), vy: Math.random() * 1.2 });
      }
      clock += step;
      const tick = calm ? 1 / 12 : 1 / 60;
      for (; clock >= tick; clock -= tick) {
        for (let i = flying.length - 1; i >= 0; i--) {
          const one = flying[i]!;
          one.vy -= 7.5 * tick;
          one.x += one.vx * tick;
          one.y += one.vy * tick;
          const floor = -high + tall + size / 2;
          if (one.y < floor) { one.y = floor; one.vy = Math.abs(one.vy) * 0.82; }
          stamp(one.x, one.y, size);
          if (Math.abs(one.x) > wide + size) flying.splice(i, 1);
        }
      }
      windows.forEach((pane, i) => {
        const age = since - 0.7 - i * (tier >= 5 ? 0.13 : 0.22);
        pane.visible = age > 0;
        const row = Math.floor(i / 4), k = i % 4, side = row % 2 ? 1 : -1;
        const fit = Math.min(1, wide * 0.72);
        pane.scale.setScalar(fit * (age < 0.08 ? 0.85 : 1));
        // Each one opens a little down and to the side of the last, clear of the points.
        const lane = row % 3;
        pane.position.set(side * wide * 0.28 + (k - 1.5) * 0.12, high * ([0.84, -0.6, -0.36][lane]!) - k * 0.1, -1.1 + i * 0.012);
      });
    },
  };
}

/** Your computer has noticed that you won. */
export const desktop: MakeStyle = ({ tier, calm, face }) => ({
  backdrop: BACKDROP,
  uniforms: {},
  font,
  letters: [
    new MeshPhysicalMaterial({ color: 0xffee10, roughness: 0.4, clearcoat: 0.6, emissive: 0xffc800, emissiveIntensity: 0.3 }),
    new MeshPhysicalMaterial({ color: 0xff10a0, roughness: 0.4, clearcoat: 0.6, emissive: 0xc00080, emissiveIntensity: 0.6 }),
  ],
  warm: 0x40a0ff, warmth: 0.4, bloom: 0.08, shake: 0.03 + tier * 0.03,
  cast: [cascade(face, tier, calm)],
});
