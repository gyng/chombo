import {
  BoxGeometry, CapsuleGeometry, Group, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, PlaneGeometry, SphereGeometry,
} from "three";
import type { ColorRepresentation, Material } from "three";
import { drawn, tileShape } from "../actors";
import type { Actor } from "../actors";

/** 0 to 1 as `now` goes from `from` to `from + long`. */
export const during = (now: number, from: number, long: number) => Math.min(1, Math.max(0, (now - from) / long));
export const easeOut = (k: number) => 1 - (1 - k) ** 3;
export const paint = (color: ColorRepresentation, roughness = 0.4) => new MeshPhysicalMaterial({ color, roughness, clearcoat: 0.6 });

/** A tile with arms, legs and eyes on top, one unit tall without the legs. The front of the skin shows the tile. */
export function buddy(skin: Material[], glove: ColorRepresentation) {
  const root = new Group();
  root.add(new Mesh(tileShape(), skin));
  const white = paint(0xffffff, 0.15), black = paint(0x080808, 0.1), sleeve = paint(0x1c1c22), hand = paint(glove);
  const pupils = [-1, 1].map((side) => {
    const eye = new Mesh(new SphereGeometry(0.15, 20, 14), white), pupil = new Mesh(new SphereGeometry(0.075, 14, 10), black);
    eye.position.set(side * 0.16, 0.54, 0.14);
    pupil.position.z = 0.1;
    eye.add(pupil);
    root.add(eye);
    return pupil;
  });
  const limb = (x: number, y: number, long: number, end: Mesh) => {
    const joint = new Group(), bone = new Mesh(new CapsuleGeometry(0.05, long, 4, 8), sleeve);
    bone.position.y = -long / 2;
    end.position.y = -long - 0.06;
    joint.position.set(x, y, 0);
    joint.add(bone, end);
    root.add(joint);
    return joint;
  };
  const arms = [-1, 1].map((side) => limb(side * 0.4, 0.08, 0.38, new Mesh(new SphereGeometry(0.12, 16, 12), hand)));
  const legs = [-1, 1].map((side) => limb(side * 0.18, -0.5, 0.2, new Mesh(new BoxGeometry(0.17, 0.1, 0.28), hand)));
  return {
    root, arms: arms as [Group, Group], legs: legs as [Group, Group],
    look(x: number, y: number) { for (const pupil of pupils) pupil.position.set(x * 0.07, y * 0.07, 0.1); },
  };
}

/** Subtitles for the setup, one after another until the points land. */
export function subtitles(lines: readonly string[], each = 1.5): Actor {
  const object = new Group();
  const cards = lines.map((line) => {
    const map = drawn(1024, 128, (pen) => {
      pen.font = 'italic bold 58px "Noto Sans CJK", "Noto Sans JP", Arial, sans-serif';
      pen.textAlign = "center";
      pen.lineWidth = 14; pen.lineJoin = "round"; pen.strokeStyle = "#000"; pen.strokeText(line, 512, 82, 1000);
      pen.fillStyle = "#ffe98a"; pen.fillText(line, 512, 82, 1000);
    });
    const card = new Mesh(new PlaneGeometry(1, 0.125), new MeshBasicMaterial({ map, transparent: true, depthTest: false }));
    card.renderOrder = 9;
    object.add(card);
    return card;
  });
  return {
    object,
    frame(time, _step, _burst, ended, view) {
      const now = Math.min(lines.length - 1, Math.floor(time / each)), wide = Math.min(2.6, view.halfWidth * 1.9);
      cards.forEach((card, i) => {
        card.visible = i === now && ended < 0;
        card.position.set(0, -view.halfHeight * 0.68, 0.1);
        card.scale.setScalar(wide);
      });
    },
  };
}
