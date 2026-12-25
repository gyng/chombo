# How Chombo is put together

Each folder in `src` may only use the ones below it. `src/layers.test.ts` holds the exact list and fails if one reaches the wrong way.

| Folder | What it does | Screen code? |
|---|---|---|
| `app` | The screens, and what is on them now | yes |
| `callout` | The full screens for wins, draws and double ron | yes |
| `dragon` | The dragon on the home screen | yes |
| `look` | Tile drawings, names of hands, touch and motion | yes |
| `ui`, `sound` | Buttons, sheets and themes. Voices, clicks and mute | yes |
| `scan` | A photo to tiles, in a worker | no |
| `hand` | The hand being entered, as it is typed or scanned | no |
| `table` | A live hand of riichi: whose turn, what they may do, what each player sees | no |
| `game` | Points, winds, honba and riichi sticks over a whole game | no |
| `replay`, `rulesets`, `score` | Reading a finished table, other countries' rules, riichi scoring | no |
| `i18n` | Every text on screen. See [translating.md](translating.md) | no |

`app/App.tsx` holds the hand being scored. `usePlace` says which screen is open, `useGame` keeps the score, and `useEndings` with `Endings` plays the end of a hand.

## A game people play

`src/table` is ready for one, but nothing on screen uses it yet.

- `deal(game, shuffled(random))` starts a hand, `legal(table, player)` lists what a player may do, and `act(table, player, act)` gives the next table. At the end, `table.game` is the score for the next hand.
- **A `Table` has every tile in it.** Only show a player `viewFor(table, player)`. It leaves out the other hands and the wall, and doesn't say who else could take a tile.
- `act` refuses anything that isn't allowed, so moves from another phone can go straight in. Check who sent them first.
- Everything is plain data, so it can be saved or sent as JSON. The same wall and moves always give the same hand, which is enough for replays and for picking up a lost connection.
- `seeded` is for tests and for replaying. Anybody who knows the seed knows the whole wall, and a 32-bit seed can be guessed, so an online game has to shuffle with `crypto.getRandomValues` on whichever machine keeps the Table.
- A turn has no clock. Whoever runs the table decides when somebody is out of time, and passes or discards for them.

**Against the computer** comes first. The page keeps the Table and picks moves for three seats, each from its own view. `score/discard.ts` already ranks discards for speed. It knows nothing about safety yet.

**With friends** comes next, phone to phone, with nothing to pay for:

1. One friend's phone hosts. It keeps the Table and sends each of the others only their view, over a WebRTC data channel. They send back moves, which go through `act`.
2. Cloudflare's free STUN server (`stun.cloudflare.com`) lets the phones find each other. They still have to swap a connection message first. That needs a small free relay, or a QR code or link passed each way.
3. Some networks block direct links. Those players can't join without a TURN relay, so say so plainly instead of waiting forever.
4. The host's phone holds every tile, so its owner could cheat. That is fine among friends, and not for strangers.
5. If the host locks their phone or leaves, the game stops. Save the Table on the host after every move so it can go on.

**Later,** a Cloudflare Durable Object per table can be the host instead. The players' side stays the same: views in, moves out. That fixes points 3 to 5, and the server does the shuffling.

The game against the computer is `app/Play.tsx`, the screen, and `app/usePlay.ts`, which holds the Table and lets `table/bot.ts` answer for the other three from their own views.

The 3D table is the `board` folder. `places.ts` says where each tile lies for a View, `motion.ts` how it gets there, `light.ts` how it is lit, and `board.ts` draws it. It lies over a flat table made of ordinary page elements, which screen readers use, and which takes over if the graphics fail. The game loads apart from the main app, so the home screen may only use `app/playing.ts` to ask about it.

So the game screen must only ever know a `View` and a way to send an `Act`. Whether the other end is this page, a friend's phone or a server is one small part to swap.

**With a camera over a real table,** nobody deals, so `deal` doesn't fit. It would record what it sees in `game`, and use `score` and `replay`.

Not handled: three players, other rulesets, paying for somebody else's yakuman, draws won by discards, and robbing a closed kan for thirteen orphans.

## Where to add things

- **A screen:** a component in `app`, opened from `usePlace` or as a sheet, with an entry in the home screen's tabs.
- **A ruleset:** a file in `rulesets`, with its names in `look/regional-names.txt`.
- **A win style:** a file in `callout/styles`, listed in `callout/show.ts`.
- **A theme:** an entry in `ui/themes.ts`.
- **A language:** see [translating.md](translating.md).
