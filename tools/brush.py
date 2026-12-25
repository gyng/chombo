"""A heavy brush of separate hairs that run dry along the way, so the streaks follow the stroke.

Used by make_call_letters.py and make_callout_letters.py. A stroke is a path with a pressure at each point.
"""
import cv2
import numpy as np

# Strokes in the order they are written: x, y and how wide the brush is pressed. A letter is 1 by 1.
LETTERS = {
    "カ": [
        [(-0.04, 0.44, 0.34), (0.12, 0.42, 0.30), (0.42, 0.33, 0.13), (0.74, 0.22, 0.24), (0.90, 0.24, 0.42), (0.90, 0.46, 0.27), (0.83, 0.72, 0.24), (0.70, 0.94, 0.38), (0.56, 0.92, 0.18), (0.38, 0.70, 0.01)],
        [(0.40, -0.10, 0.34), (0.45, 0.06, 0.36), (0.42, 0.36, 0.20), (0.24, 0.74, 0.17), (-0.20, 1.14, 0.01)],
    ],
    "ン": [
        [(0.00, 0.04, 0.16), (0.16, 0.18, 0.36), (0.30, 0.32, 0.42)],
        [(-0.02, 0.88, 0.46), (0.14, 0.88, 0.38), (0.44, 0.68, 0.22), (0.76, 0.32, 0.15), (1.18, -0.24, 0.01)],
    ],
    "チ": [
        [(0.90, -0.08, 0.40), (0.72, 0.03, 0.28), (0.42, 0.16, 0.15), (-0.02, 0.24, 0.01)],
        [(-0.08, 0.53, 0.38), (0.10, 0.52, 0.26), (0.46, 0.45, 0.12), (0.84, 0.38, 0.26), (1.02, 0.39, 0.38)],
        [(0.52, 0.12, 0.17), (0.56, 0.38, 0.27), (0.48, 0.70, 0.25), (0.26, 0.96, 0.13), (-0.06, 1.18, 0.01)],
    ],
    "ー": [[(0.00, 0.46, 0.46), (0.16, 0.50, 0.36), (0.44, 0.49, 0.17), (0.78, 0.43, 0.27), (1.02, 0.44, 0.43)]],
    "ポ": [
        [(-0.08, 0.40, 0.36), (0.08, 0.38, 0.27), (0.42, 0.31, 0.12), (0.74, 0.26, 0.24), (0.88, 0.27, 0.34)],
        [(0.40, -0.10, 0.34), (0.46, 0.06, 0.33), (0.48, 0.42, 0.19), (0.49, 0.76, 0.28), (0.44, 0.98, 0.40), (0.32, 0.96, 0.18), (0.14, 0.78, 0.01)],
        [(0.16, 0.56, 0.32), (0.08, 0.70, 0.22), (-0.20, 0.98, 0.01)],
        [(0.72, 0.50, 0.08), (0.84, 0.64, 0.28), (0.95, 0.82, 0.38)],
        [(1.13, -0.13, 0.13), (1.00, -0.06, 0.13), (1.01, 0.08, 0.14), (1.16, 0.09, 0.12), (1.20, -0.04, 0.11), (1.12, -0.13, 0.08)],
    ],
    "リ": [
        [(0.08, 0.06, 0.38), (0.14, 0.20, 0.32), (0.16, 0.42, 0.20), (0.10, 0.70, 0.06)],
        [(0.68, -0.08, 0.42), (0.76, 0.10, 0.36), (0.79, 0.40, 0.22), (0.68, 0.72, 0.23), (0.44, 1.00, 0.13), (0.08, 1.24, 0.01)],
    ],
}
STEPS, HAIRS = 420, 64
# How far the letters lean forward, and how much each line climbs to the right.
LEAN, RISE = 0.16, 0.07
dice = np.random.default_rng(11)


def curve(points):
    """A smooth line through the points, evenly spaced."""
    p = np.array(points, float)
    p = np.vstack([2 * p[0] - p[1], p, 2 * p[-1] - p[-2]])
    out = []
    for a, b, c, d in zip(p, p[1:], p[2:], p[3:]):
        t = np.linspace(0, 1, 80, endpoint=False)[:, None]
        out.append(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t**2 + (3 * b - a - 3 * c + d) * t**3))
    line = np.vstack([*out, p[-2][None]])
    far = np.r_[0, np.cumsum(np.hypot(*np.diff(line[:, :2], axis=0).T))]
    even = np.linspace(0, far[-1], STEPS)
    return np.column_stack([np.interp(even, far, line[:, i]) for i in range(3)])


def smooth(count, every):
    knots = dice.random(max(4, count // every + 3))
    return np.interp(np.linspace(0, len(knots) - 1, count), np.arange(len(knots)), knots)


def paint(full, solid, face, points, origin, size, dryness, lean=LEAN, rise=RISE):
    """`full` is every place the brush went, `solid` where it left ink, and `face` where it left plenty."""
    line = curve([(x + (0.5 - y) * lean, y - x * rise, wide) for x, y, wide in points])
    way = np.gradient(line[:, :2], axis=0)
    way /= np.hypot(*way.T)[:, None] + 1e-9
    # The corner of a hook is turned gradually, or the hairs would cross.
    way = cv2.GaussianBlur(way, (1, 0), sigmaX=0.1, sigmaY=5) if len(points) > 5 else way
    side = np.column_stack([-way[:, 1], way[:, 0]])
    wide = np.maximum(line[:, 2], 0.004) * size * (1 + 0.1 * (smooth(STEPS, 40) - 0.5))
    ends_sharp = points[-1][2] < 0.03
    along = np.linspace(0, 1, STEPS)
    for hair in np.linspace(-1, 1, HAIRS):
        # Round where the brush is pressed down, and where it stops before being lifted.
        reach = max(0.2, np.sum(np.hypot(*np.diff(line[:, :2], axis=0).T)))
        curved = 1 - np.sqrt(max(0, 1 - hair**2))
        head, tail = curved * points[0][2] / 2 / reach, 0 if ends_sharp else curved * points[-1][2] / 2 / reach
        begin, end = head + dice.random() * 0.006, 1 - tail - (0 if ends_sharp else dice.random() * 0.02)
        spots = np.array(origin) + line[:, :2] * size + side * (hair * wide / 2 + dice.normal(0, 1.2))[:, None]
        # Hairs hold less ink as they go, those at the edges least.
        ink = 0.62 * smooth(STEPS, 110) + 0.38 * smooth(STEPS, 26)
        # Where the brush is pressed hard it is wet, and where it skims it is dry.
        press = np.clip(line[:, 2] / 0.3, 0, 1)
        dry = dryness * (0.05 + 0.75 * along) * (1.15 - press) * (0.7 + 0.6 * abs(hair))
        # A long stroke runs out of ink before it ends, and only some of the hairs still mark the paper.
        tail_dry = min(1, reach / 0.9) * np.clip((along - 0.42) / 0.58, 0, 1) ** 1.25 * (0.95 if ends_sharp else 0.6)
        dry = dry + tail_dry * (0.75 + 0.4 * abs(hair))
        for i in range(1, STEPS):
            if not begin <= along[i] <= end:
                continue
            a, b = (tuple(int(v * 8) for v in spots[k]) for k in (i - 1, i))
            thick = max(2, int(wide[i] / HAIRS * 1.35 + 1))
            cv2.line(full, a, b, 1, thick + 5, cv2.LINE_8, 3)
            if ink[i] > dry[i] * 0.8:
                cv2.line(solid, a, b, 1, thick + 2, cv2.LINE_8, 3)
            if ink[i] > dry[i]:
                cv2.line(face, a, b, 1, thick, cv2.LINE_8, 3)


def spatter(solid, face, points, origin, size, drops=9, lean=LEAN, rise=RISE):
    """Ink thrown off where a stroke ends."""
    (x0, y0, _), (x1, y1, wide) = [(x + (0.5 - y) * lean, y - x * rise, w) for x, y, w in points[-2:]]
    way = np.arctan2(y1 - y0, x1 - x0)
    for _ in range(drops):
        turn, far = way + dice.normal(0, 0.38), size * (0.07 + wide * 0.5 + dice.gamma(1.4, 0.06))
        at = (int(origin[0] + x1 * size + np.cos(turn) * far), int(origin[1] + y1 * size + np.sin(turn) * far))
        r = max(3, int(dice.gamma(1.3, 3.6)))
        for page in (solid, face):
            cv2.ellipse(page, at, (int(r * dice.uniform(1.4, 3.6)), r), float(np.degrees(turn)), 0, 360, 1, -1)


def traced(ink, fine, least):
    out, (contours, _) = [], cv2.findContours(ink, cv2.RETR_CCOMP, cv2.CHAIN_APPROX_NONE)
    for line in contours:
        points = cv2.approxPolyDP(line, fine, True)[:, 0].tolist()
        if cv2.contourArea(line) < least or len(points) < 3:
            continue
        steps = [f"{x - a} {y - b}" for (a, b), (x, y) in zip(points, points[1:])]
        out.append(f"M{points[0][0]} {points[0][1]}l{' '.join(steps)}z")
    return "".join(out)


def pool(full, solid, face, reach=15):
    """Wet ink pools in the corners where strokes meet."""
    pooled = (cv2.GaussianBlur(full.astype(np.float32), (0, 0), reach) > 0.5) & (full == 0)
    return (solid | pooled).astype(np.uint8), (face | pooled).astype(np.uint8)
