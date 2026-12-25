# Links into the app

Add these to `https://gyng.github.io/chombo/`. They work with no signal once the app has been opened before.

## Screens

| Link | Opens |
|---|---|
| `?do=play` | The game against the computer, or the one left unfinished |
| `?do=scan` | The camera |
| `?do=hand` | The scoring screen |
| `?do=score` | A scored game for four, or the one under way |
| `?do=guide` | The reference: yaku. Also `?do=hands`, `?do=points` and `?do=fu` |
| `?do=wins` | The gallery of win styles |
| `?do=themes`, `?do=settings` | Themes, Settings |

`?do=shared` is only for photos shared from another app.

## A hand

**Share hand** makes these. They can also be written by hand:

`?hand=234567m345p67888s&dora=1m&seat=s&riichi=1`

| Part | Means | If left out |
|---|---|---|
| `hand` | The tiles not in called sets, with the winning tile last. `m` characters, `p` dots, `s` bamboo, `z` winds and dragons (1 to 7: East South West North White Green Red). `0` is a red five | needed |
| `call` | Called sets, with dots between: `c234m` chi, `p777z` pon, `k1111p` open kan, `a1111p` closed kan | none |
| `by` | `tsumo` | ron |
| `seat`, `round` | `e`, `s`, `w` or `n` | east |
| `dora`, `ura` | Indicator tiles | none |
| `riichi` | `1`, or `2` for double | none |
| `with` | With dots between: `ippatsu`, `lastTile`, `afterKan`, `robbedKan`, `firstTurn`, `lastOfKind`, `dealerDiscarded` | none |
| `honba`, `riichiSticks`, `repeats` | Counts | 0 |
| `rules` | `hongkong`, `singapore`, `taiwan` or `china` | riichi |
| `flowers`, `animals` | Numbers with dots between, from 0 in the order shown on screen | none |
| `set.minimum`, `set.limit` and so on | How those rules were set | as set on this phone |

American hands have no link, because they are typed in as points. The code is `src/hand/link.ts`. Changing what a part means would break links people have already sent, so only add new ones.
