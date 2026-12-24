"""Score random winning hands with the independent `mahjong` package (MIT).

    pip install mahjong==2.3.0
    python tools/make_score_fixtures.py src/score/reference-hands.json

The output is what src/score/reference.test.ts compares our scorer against.
"""

import json
import random
import sys

from mahjong.hand_calculating.hand import HandCalculator
from mahjong.hand_calculating.hand_config import HandConfig, OptionalRules
from mahjong.meld import Meld

COUNT = 4000
STYLES = ["any", "any", "any", "runs", "triplets", "one_suit", "half_flush", "ends", "simples",
          "honors", "green", "pairs", "orphans", "gates", "value", "same_run"]
GREENS = [19, 20, 21, 23, 25, 32]
ENDS = [0, 8, 9, 17, 18, 26]
rng = random.Random(20261224)


def random_sets(style):
    """Four sets and a pair, as (type, kinds), biased towards a style."""
    suit = rng.randrange(3)
    pool = {
        "one_suit": range(suit * 9, suit * 9 + 9),
        "half_flush": [*range(suit * 9, suit * 9 + 9), *range(27, 34)],
        "ends": [*ENDS, *range(27, 34)] if rng.random() < 0.7 else ENDS,
        "simples": [k for k in range(27) if k % 9 not in (0, 8)],
        "honors": range(27, 34),
        "green": GREENS,
        "value": [*range(27), *[31, 32, 33] * 6],
    }.get(style, range(34))
    pool = list(pool)
    run_chance = {"runs": 0.95, "triplets": 0.05, "honors": 0, "green": 0.3, "value": 0.3,
                  "ends": 0.5, "same_run": 0.9}.get(style, 0.6)
    starts = [k for k in range(27) if k % 9 <= 6 and all(k + i in pool for i in range(3))]
    if style == "ends":
        starts = [k for k in range(27) if k % 9 in (0, 6)]
    rank = rng.randrange(7)
    sets = []
    for _ in range(4):
        if starts and rng.random() < run_chance:
            start = rng.randrange(3) * 9 + rank if style == "same_run" else rng.choice(starts)
            sets.append(("chi", [start, start + 1, start + 2]))
        else:
            sets.append(("pon", [rng.choice(pool)] * 3))
    return sets, [rng.choice(pool)] * 2


def build(style):
    """Concealed kinds and called sets, or None when it needs a fifth copy."""
    if style == "pairs":
        pool = rng.choice([range(34), range(27, 34), [*ENDS, *range(27, 34)], range(9)])
        return [k for k in rng.sample(list(pool), 7) for _ in range(2)], []
    if style == "orphans":
        kinds = [*ENDS, *range(27, 34)]
        return kinds + [rng.choice(kinds)], []
    if style == "gates":
        start = rng.randrange(3) * 9
        ranks = [0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 8, rng.randrange(9)]
        return [start + r for r in ranks], []
    sets, pair = random_sets(style)
    call_chance = rng.choice([0, 0, 0.3, 0.8])
    concealed, melds = list(pair), []
    for kind, tiles in sets:
        if kind == "pon" and rng.random() < 0.25:
            melds.append((rng.choice(["openKan", "closedKan"]), tiles + tiles[:1]))
        elif rng.random() < call_chance:
            melds.append((kind, tiles))
        else:
            concealed += tiles
    kinds = concealed + [k for _, tiles in melds for k in tiles]
    return (concealed, melds) if max(map(kinds.count, kinds)) <= 4 else None


def text(tile_id):
    kind = tile_id // 4
    return f"{0 if tile_id in (16, 52, 88) else kind % 9 + 1}{'mpsz'[kind // 9]}"


def case():
    built = None
    while built is None:
        built = build(rng.choice(STYLES))
    concealed_kinds, meld_kinds = built
    # Physical tiles: the library uses ids 0-135, with 16, 52 and 88 the red fives.
    copies = {kind: rng.sample(range(kind * 4, kind * 4 + 4), 4) for kind in range(34)}
    draw = lambda kind: copies[kind].pop()
    concealed = [draw(k) for k in concealed_kinds]
    melds = [(kind, [draw(k) for k in tiles]) for kind, tiles in meld_kinds]
    left = [tile for tiles in copies.values() for tile in tiles]
    rng.shuffle(left)

    winning = rng.choice(concealed)
    tsumo = rng.random() < 0.5
    closed = all(kind == "closedKan" for kind, _ in melds)
    has_kan = any("Kan" in kind for kind, _ in melds)
    seat, round_wind = rng.randrange(4), rng.randrange(2)
    chance = lambda p: rng.random() < p
    s = {"win": "tsumo" if tsumo else "ron", "seatWind": seat, "roundWind": round_wind}
    if closed and chance(0.4):
        s["riichi"] = "double" if chance(0.15) else "single"
        s["ippatsu"] = chance(0.25)
    if tsumo and has_kan and not s.get("ippatsu") and chance(0.2):
        s["afterKan"] = True
    elif chance(0.05):
        s["lastTile"] = True
    elif not tsumo and chance(0.05):
        s["robbedKan"] = True
    elif tsumo and not melds and "riichi" not in s and chance(0.05):
        s["firstTurn"] = True
    dora = [left.pop() for _ in range(rng.choice([1, 1, 2, 3]))]
    ura = [left.pop() for _ in dora] if "riichi" in s else []
    s["honba"], s["riichiSticks"] = rng.randrange(4), rng.randrange(3)
    rules = {"roundUpMangan": chance(0.3), "doubleYakuman": chance(0.3), "openTanyao": chance(0.8)}

    options = OptionalRules(
        has_open_tanyao=rules["openTanyao"], has_aka_dora=True,
        has_double_yakuman=rules["doubleYakuman"], kiriage=rules["roundUpMangan"],
        kazoe_limit=HandConfig.KAZOE_LIMITED, limit_to_sextuple_yakuman=False)
    config = HandConfig(
        is_tsumo=tsumo, is_riichi="riichi" in s, is_daburu_riichi=s.get("riichi") == "double",
        is_ippatsu=s.get("ippatsu", False), is_rinshan=s.get("afterKan", False),
        is_chankan=s.get("robbedKan", False), is_haitei=tsumo and s.get("lastTile", False),
        is_houtei=not tsumo and s.get("lastTile", False),
        is_tenhou=s.get("firstTurn", False) and seat == 0,
        is_chiihou=s.get("firstTurn", False) and seat != 0,
        player_wind=27 + seat, round_wind=27 + round_wind,
        tsumi_number=s["honba"], kyoutaku_number=s["riichiSticks"], options=options)
    library_melds = [
        Meld({"chi": Meld.CHI, "pon": Meld.PON}.get(kind, Meld.KAN), sorted(tiles),
             opened=kind != "closedKan") for kind, tiles in melds]
    result = HandCalculator.estimate_hand_value(
        sorted(concealed + [t for _, tiles in melds for t in tiles]), winning,
        melds=library_melds, dora_indicators=dora, ura_dora_indicators=ura, config=config)

    join = lambda tiles: "".join(map(text, sorted(tiles)))
    record = {
        "concealed": join(concealed), "winning": text(winning),
        "melds": [[kind, join(tiles)] for kind, tiles in melds],
        "dora": join(dora), "ura": join(ura), "situation": s, "rules": rules}
    if result.error:
        record["expected"] = {"error": result.error}
    else:
        record["expected"] = {
            "han": result.han, "fu": result.fu, "main": result.cost["main"],
            "additional": result.cost["additional"], "total": result.cost["total"],
            "bonus": [result.cost["main_bonus"], result.cost["additional_bonus"]],
            "yaku": [y.name for y in result.yaku]}
    return record


cases = [case() for _ in range(COUNT)]
with open(sys.argv[1], "w", encoding="utf-8", newline="\n") as out:
    out.write("[\n" + ",\n".join(json.dumps(c, separators=(",", ":")) for c in cases) + "\n]\n")
