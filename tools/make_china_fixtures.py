"""Score random hands with PyMahjongGB, an unrelated implementation, to test ours against.

    uv pip install pymahjonggb && python tools/make_china_fixtures.py > src/rulesets/china-hands.json
"""
import json
import random
import sys

from MahjongGB import MahjongFanCalculator

random.seed(8)
LETTER = "WBT"  # characters, dots, bamboo


def name(kind):
    if kind >= 31:
        return f"J{[3, 2, 1][kind - 31]}"  # theirs run red, green, white
    return f"F{kind - 26}" if kind >= 27 else f"{LETTER[kind // 9]}{kind % 9 + 1}"


def random_hand():
    """Sets drawn from a narrow choice of tiles, so rare hands turn up often."""
    suits = random.choice([[0, 1, 2], [0, 1, 2], [0, 1], [random.randrange(3)]])
    honors = random.random() < 0.4
    low, high = random.choice([(1, 9), (1, 9), (1, 9), (1, 4), (6, 9), (4, 6), (2, 8), (3, 7)])
    run_share = random.choice([0.9, 0.6, 0.6, 0.1])
    ends = random.random() < 0.1
    form = random.random()
    counts = [0] * 34
    if form < 0.04:
        pool = [k for k in range(34) if k >= 27 and honors or k < 27 and k // 9 in suits and low <= k % 9 + 1 <= high]
        pairs = [random.choice(pool) for _ in range(7)]
        return [], [k for k in pairs for _ in range(2)]
    order = random.sample(range(3), 3)
    knitted = [s * 9 + order[s] + step for s in range(3) for step in (0, 3, 6)]
    if form < 0.08:
        return [], random.sample(knitted + list(range(27, 34)), 14)
    if form < 0.09:
        orphans = [0, 8, 9, 17, 18, 26, *range(27, 34)]
        return [], orphans + [random.choice(orphans)]
    sets, loose = [], []
    many = 4
    if form < 0.15:
        loose, many = list(knitted), 1
    for _ in range(many):
        suit = random.choice(suits)
        if random.random() < run_share:
            start = random.choice([1, 7]) if ends else random.randint(low, max(low, high - 2))
            start = min(start, 7)
            sets.append(("chi", suit * 9 + start - 1))
        else:
            rank = random.choice([1, 9]) if ends else random.randint(low, high)
            kind = random.randrange(27, 34) if honors and random.random() < 0.5 else suit * 9 + rank - 1
            sets.append((random.choice(["pon", "pon", "pon", "openKan", "closedKan"]), kind))
    pair = random.randrange(27, 34) if honors and random.random() < 0.4 else random.choice(suits) * 9 + random.randint(low, high) - 1
    melds = []
    share = random.choice([0, 0, 0.4, 1])
    for kind, tile in sets:
        if kind.endswith("Kan") or random.random() < share:
            melds.append((kind, tile))
        else:
            loose += [tile, tile + 1, tile + 2] if kind == "chi" else [tile] * 3
    return melds, loose + [pair, pair]


cases, failed = [], 0
while len(cases) < 5000:
    melds, loose = random_hand()
    counts = [0] * 34
    for k in loose:
        counts[k] += 1
    for kind, tile in melds:
        for k in ([tile, tile + 1, tile + 2] if kind == "chi" else [tile] * (3 if kind == "pon" else 4)):
            counts[k] += 1
    if max(counts) > 4:
        continue
    winning = random.choice(loose)
    drawn = random.random() < 0.4
    has_kong = any(kind.endswith("Kan") for kind, _ in melds)
    kong = random.random() < 0.08 and (has_kong if drawn else counts[winning] == 1)
    last = random.random() < 0.05 and not kong
    of_kind = random.random() < 0.05 and loose.count(winning) == 1 and not kong
    seat, prevalent = random.randrange(4), random.randrange(4)
    rest = list(loose)
    rest.remove(winning)
    packs = tuple(
        ("CHI", name(t + 1), 1) if k == "chi" else ("PENG", name(t), 1) if k == "pon" else ("GANG", name(t), 0 if k == "closedKan" else 1)
        for k, t in melds
    )
    try:
        fans = MahjongFanCalculator(packs, tuple(map(name, rest)), name(winning), 0, drawn, of_kind, kong, last, seat, prevalent, True)
    except Exception as error:
        failed += 1
        print(error, melds, loose, file=sys.stderr) if failed < 5 else None
        continue
    cases.append({
        "melds": melds, "tiles": sorted(rest), "winning": winning, "drawn": drawn, "ofKind": of_kind, "kong": kong, "last": last,
        "seat": seat, "round": prevalent, "fans": {en: [points, n] for points, n, _, en in fans},
    })
print(f"{len(cases)} hands, {failed} refused", file=sys.stderr)
print(json.dumps(cases, separators=(",", ":")))
