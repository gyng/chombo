// The instruments of the vector and black glass looks. Every line is a stroke, like the real thing.
const between = (a, b) => a + Math.random() * (b - a);
/** Which strokes make each letter, on a clock display's seven. */
const LETTERS = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcfgd", H: "fegbc", A: "efabcg", N: "efabc", F: "afge", U: "febcd", R: "efabg", O: "abcdef" };
const STROKES = { a: [0, 0, 1, 0], b: [1, 0, 1, 1], c: [1, 1, 1, 2], d: [0, 2, 1, 2], e: [0, 1, 0, 2], f: [0, 0, 0, 1], g: [0, 1, 1, 1] };

/** Three inks: dim, bright and white. Each stroke is drawn wide and faint, then thin and bright, so it glows. */
export function drawInstruments(canvas, pen, { w, h, dpr, look, t, at, glitch, roar, seen, dim, bright }) {
  const sharp = Math.min(dpr, 1.5), W = Math.round(w * sharp), H = Math.round(h * sharp);
  if (canvas.width !== W || canvas.height !== H) Object.assign(canvas, { width: W, height: H });
  pen.setTransform(sharp, 0, 0, sharp, 0, 0);
  pen.clearRect(0, 0, w, h);
  if (look !== "vector" && look !== "cockpit") return;
  const paths = { dim: new Path2D(), bright: new Path2D(), white: new Path2D() };
  const line = (ink, ...points) => {
    paths[ink].moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) paths[ink].lineTo(points[i], points[i + 1]);
  };
  const say = (ink, text, x, y, size) => {
    for (const letter of String(text)) {
      for (const stroke of LETTERS[letter] ?? "") {
        const [a, b, c, d] = STROKES[stroke];
        line(ink, x + a * size, y + b * size, x + c * size, y + d * size);
      }
      x += size * 1.7;
    }
  };
  const cx = w / 2 - at.x * 14 + between(-8, 8) * glitch, horizon = h * (look === "cockpit" ? 0.635 : 0.6) - at.y * 6;
  for (let i = 0; i < 9; i++) {
    const y = horizon + (h - horizon) * ((i + ((t * 0.35) % 1)) / 9) ** 2.4 * 1.15;
    line("dim", 0, y, w, y);
  }
  for (let i = -9; i <= 9; i++) line("dim", cx + i * 13, horizon, cx + i * 120, h);
  if (look === "cockpit") {
    const roll = Math.sin(t * 0.6) * 0.09 + at.x * 0.12, middle = h * 0.33, c = Math.cos(roll), s = Math.sin(roll), reach = Math.min(w, 430);
    const turned = (x, y) => [cx + x * c - y * s, middle + x * s + y * c];
    for (const i of [-3, -2, -1, 1, 2, 3]) {
      const y = i * 46 + Math.sin(t * 0.5) * 14;
      for (const d of [-1, 1]) line("dim", ...turned(d * reach * 0.3, y), ...turned(d * reach * 0.4, y), ...turned(d * reach * 0.4, y + (i > 0 ? -7 : 7)));
    }
    const tape = (x, d, value) => {
      for (let i = -6; i <= 6; i++) {
        const mark = Math.floor(value) + i, y = middle + (value - mark) * 22;
        line("dim", x, y, x + d * (mark % 5 ? 6 : 12), y);
        if (mark % 5 === 0 && Math.abs(i) < 6) say("dim", ((mark % 100) + 100) % 100, d > 0 ? x + 16 : x - 32, y - 4, 4);
      }
      line("bright", x + d * 16, middle, x + d * 24, middle - 6, x + d * 24, middle + 6, x + d * 16, middle);
    };
    tape(6, 1, t * 3.1);
    tape(w - 6, -1, 40 + Math.sin(t * 0.7) * 18);
    say("bright", roar > 0.3 ? "RON" : "HAN", 12, h * 0.2, 6);
    say("dim", roar > 0.3 ? 13 : 1 + (Math.floor(t * 1.3) % 13), 12, h * 0.2 + 18, 8);
    say("bright", "FU", w - 32, h * 0.2, 6);
    say("dim", 20 + (Math.floor(t * 0.9) % 9) * 10, w - 38, h * 0.2 + 18, 8);
    const x = seen.x * w + 4, y = seen.y * h, size = 62 + Math.sin(t * 3) * 3 - roar * 10;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) line("bright", x + a * size, y + b * (size - 15), x + a * size, y + b * size, x + a * (size - 15), y + b * size);
  } else {
    for (let i = 0; i < 26; i++) {
      const a = i * 2.399, d = ((i * 0.137 + t * 0.16) % 1) ** 2 * h * 0.7, e = d * 1.09 + 2;
      line(i % 3 ? "dim" : "white", cx + Math.cos(a) * d, h * 0.32 + Math.sin(a) * d, cx + Math.cos(a) * e, h * 0.32 + Math.sin(a) * e);
    }
  }
  pen.lineCap = "round";
  for (const [ink, color, strength] of [["dim", dim, 0.32], ["bright", bright, 0.95], ["white", "#fff", 0.6]]) {
    pen.strokeStyle = color;
    pen.globalAlpha = strength * 0.28;
    pen.lineWidth = 5;
    pen.stroke(paths[ink]);
    pen.globalAlpha = strength * between(0.9, 1);
    pen.lineWidth = 1.4;
    pen.stroke(paths[ink]);
  }
}
