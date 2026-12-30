# Developing Chombo

```sh
npm install
npm run dev
npm test
npm run build
npm run phone               # secure page for a phone on the same network, port 4443
node tools/check-callouts.mjs  # plays wins of every size and style and saves screenshots; needs Chrome
node tools/check-home.mjs  # the home screen, its dragon and how fast it opens; needs Chrome
node tools/make-dragon.mjs still  # retakes the picture shown where the dragon can't run
node tools/check-styles-menu.mjs  # tries everything in Settings; needs Chrome
node tools/check-title.mjs  # the glitching title and the fonts; needs Chrome
node tools/check-corrections.mjs  # misread, doubtful, missing and extra tiles, and putting them right
node tools/check-guide.mjs  # the yaku guide and the discard helper
node tools/check-flowers.mjs  # scans a hand with flowers and animals; needs Chrome and a picture in data/
python tools/make_messy_photos.py && node tools/measure-messy.mjs  # how many messily laid hands need no correction, kind by kind
python tools/make_hard_photos.py && node tools/check-scanner.mjs  # a hand photographed badly in 25 ways; needs Chrome and the pictures in data/
node tools/check-examples.mjs  # the example hands; needs Chrome
node tools/check-feel.mjs  # tiles in motion, layout that holds still, reduced motion; needs Chrome
node tools/measure.mjs  # layout shift, download size and slow moments on a slowed-down phone
node tools/compare.mjs old/dist dist  # the same work in two builds, turn by turn
node tools/check-game.mjs   # moving between hands and between rules; needs Chrome
python tools/make_callout_letters.py folder  # paints the win screens' words; the folder holds KanjiVG's SVG of each letter
python tools/make_call_letters.py  # paints the calls of the game, and the sweep of ink behind all of them; run it first
python tools/make_pixel_font.py <originals>  # the title's font, redrawn with fewer points so pages open faster
python tools/make_fonts.py  # run after adding Japanese or Chinese text; a unit test fails if you forget
node tools/check-themes.mjs  # every theme, how easy it is to read, and quick changes; needs Chrome
node tools/check-links.mjs  # links to screens and shared hands, see links.md; needs Chrome
node tools/shoot-readme.mjs  # retakes the README pictures; needs Chrome and pictures in data/
node tools/film-readme.mjs  # films its GIFs; needs Chrome and ffmpeg
node tools/check-endings.mjs  # draws, double ron, the win gallery and mute; needs Chrome
node tools/check-translatable.mjs  # finds text on screen that nobody could translate; needs Chrome
node tools/check-languages.mjs  # the main screens in every language; needs Chrome
node tools/messages.mjs     # counts the texts, or makes and updates a language
node tools/check-rules.mjs  # every ruleset; needs Chrome
node tools/check-live.mjs   # the published site; needs Chrome and the pictures in data/
node tools/shoot-readme.mjs # the README pictures, link preview and icons; needs Chrome and the pictures in data/
node tools/check-app.mjs    # headless browser checks of the last build; needs Chrome and the pictures in data/
```

Players read `CHANGELOG.md`. [How to write it, and make a release](release-notes.md).

Phones only allow the live camera on a secure page. `npm run phone` signs its own, so the phone
shows a warning to accept once. On a plain http page, scanning uses the phone's normal camera instead.

[How the parts fit together](architecture.md), and what is ready for a playable game. [Translating](translating.md).

- `src/score`: the scorer. Plain TypeScript with no browser code.
- `src/scan`: finds and names tiles in a photo, and works out what each one is for.
- `src/replay`: works out the order of play from the discards and calls.
- `src/game`: the score keeper.
- `src/table`: the rules of play for a live hand. Not used on screen yet. `TABLE_GAMES=4 TABLE_FIRST=100 npx vitest run src/table` plays more games against itself.
- `src/hand`: the hand being entered.
- `src/look`: tile drawings, names, touch and motion.
- `src/i18n`: every text on screen.
- `src/app`: the screens.
- `vision`: makes the training pictures, and trains and tests the three models.
- `src/dragon`: the dragon on the home screen and in one win style. It is drawn by a worker, so building its shaders never holds the page up. `dragon.ts` is the page's side; `engine.js` draws, `life.js` decides what it does.
- `src/callout`: the win callouts, in three.js. `show.ts` decides how big a win looks, and `styles/` how each style looks.
- `vision/examples.py`: renders the example hands in `public/examples`, in Blender.
- `src/ui`: the design system, a thin layer over [Radix Themes](https://www.radix-ui.com/themes). Use these
  controls and the names in `tokens.css` rather than new colors or sizes.

Pushing to `main` tests the app and publishes it with GitHub Pages, once Pages is set to
"GitHub Actions" in the repository settings.

`npm test` compares the scorer with 4,000 random hands scored by the unrelated
[`mahjong`](https://pypi.org/project/mahjong/) Python package. `tools/make_score_fixtures.py` generates them.

Not covered: liability payments (pao), nagashi mangan, renhou and three-player games.

## How the rules were checked

| Rules | Based on | Checked against |
|---|---|---|
| Hong Kong | the usual faan table | `hk-mahjong`, 3,000 random hands |
| Singapore | singaporemahjong.com | worked examples |
| Taiwan | the common sixteen-tile table | worked examples |
| China | the 2006 competition rulebook | PyMahjongGB, 5,000 random hands |
| American | the value on the player's own card | worked examples |

Flowers and animals are read by a second model, only downloaded under rules that use them.

## Movement and speed

- `src/look/feel.ts` has the flights, bounces, clicks and buzzes. Clicks are computed, not files. Springs are `--bouncy` and `--firm` in `src/ui/tokens.css`.
- React Compiler skips redrawing what hasn't changed. It gives up on code it can't handle without saying so, so `src/app/compiled.test.ts` checks the main screen. Components that show names say `"use no memo"`, because names depend on a setting the compiler can't see.
- `tools/trim-css.ts` drops the styles of Radix components the app doesn't use.
- The tile drawings in `public/tiles` were shrunk with `svgo --precision 2`.

## Installed app

`tools/offline.ts` writes the service worker at build time. Small files are kept on the first visit; the models, sounds and win effects once they have been used. An installed app fetches the riichi models by itself. A new version waits until somebody taps Update, unless the open page is already that version. `src/app/install.ts` has the page's side of it. Check with `tools/check-pwa.mjs` and `tools/check-offline.mjs`.

It also sends the page with the headers that browsers want before a page may use several cores (`Cross-Origin-Opener-Policy` and `Cross-Origin-Embedder-Policy`), since GitHub Pages can't. So the first visit reads photos on one core, and later ones on up to four. `src/scan/cores.ts` decides, and goes back to one core if a phone can't cope. Because of those headers, nothing from another site can be embedded in the page unless that site allows it.

## Looking for trouble

`tools/check-monkey.mjs` taps at random under every ruleset, watching for errors, and audits the main screens for accessibility. Give it a number to repeat a run. `tools/shoot-tour.mjs` photographs every main screen.
