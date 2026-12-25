# Chombo

**Photograph a winning mahjong hand and see who pays what.** Then keep score, look up a yaku, or play riichi against the computer.
Free, in your phone's browser, with nothing to install.

### [Open Chombo](https://gyng.github.io/chombo/)

Your photos are read on your phone and never uploaded.

<img src="docs/images/home.gif" width="240" alt="The home screen: a dragon made of mahjong tiles breathes fire above the menu">

## Score a hand

| Line up the tiles | Check what it read | See why |
|:---:|:---:|:---:|
| <img src="docs/images/camera.jpg" width="240" alt="The camera with outlines for the dora, hand, winning tile and called sets"> | <img src="docs/images/check.jpg" width="240" alt="Tiles cropped from the photo above the tiles they were read as, with two marked as unsure"> | <img src="docs/images/scholar.jpg" width="240" alt="Scholar mode listing each yaku and fu for a 5,800 point hand"> |

## Win in style

Sixteen win screens, called out by an anime girl or a yakuza. The bigger the hand, the wilder it gets.
See them all under **Wins** on the home screen.

| Bowling alley | Vault heist |
|:---:|:---:|
| <img src="docs/images/win-bowling.gif" width="220" alt="A bowling ball scatters the tiles: Perfect game!"> | <img src="docs/images/win-heist.gif" width="220" alt="A masked tile on a rope cracks a vault full of gold: Crime of the century!!"> |
| **Monster attack** | **Cow abduction** |
| <img src="docs/images/win-kaiju.gif" width="220" alt="A giant tile punches a monster out of the city: Hero of the tiles!!"> | <img src="docs/images/win-cows.gif" width="220" alt="A flying saucer lifts a field of cows: Holy cow!!"> |

## And more

| Play the computer | Keep score | Pick a theme |
|:---:|:---:|:---:|
| <img src="docs/images/play.gif" width="180" alt="A game of riichi on a green 3D table, with tiles thrown in from every side"> | <img src="docs/images/game.jpg" width="180" alt="The scoreboard for four players, in dark mode"> | <img src="docs/images/themes.gif" width="180" alt="The theme picker changing from light to dark, iPhone, Sakura, Arcade and Terminal"> |

## How to use it

1. Tap the camera beside **Score a hand** and line the tiles up with the outlines. Leave a gap before the winning tile. You can also choose a photo, or tap **Score a hand** to enter the tiles yourself.
2. Compare the tiles with your photo. Any marked **?** are ones it wasn't sure of. Tap a tile to swap it, or drag it to move it. The gold one at the end is the winning tile.
3. Tap **Score**, then set riichi, winds and how the hand was won.
4. Tap **Show win** for the fireworks.

No tiles handy? Tap **Score a hand** and try one of the example hands.

### Keep it on your phone

Chombo can be installed like an app: open **Settings → Install app**. It then opens full screen, and once it has read its first photo it works without a signal. On Android you can also share a photo to it straight from your gallery, or hold its icon to jump to the camera, a game or the reference.

## What it does

- **Reads the whole win:** the hand, called sets, dora and ura dora.
- **Explains the score:** Scholar mode shows why each yaku counts and where the fu comes from.
- **Keeps score** for a four-player riichi game: points, dealer, honba and riichi sticks. Enter a win by its tiles, or just its han and fu. There is a timer, and a tally across games.
- **Plays riichi** against three computer players on a 3D table, upright or sideways, with or without a signal. Turn on hints if you are learning, or turn the graphics down on an older phone.
- **Suggests a discard** when your hand isn't finished, going for the fastest way to ready.
- **Has a reference:** every yaku with an example, a points table by han and fu, and how fu add up. It is under **Reference**.
- **Shares a hand:** tap **Share hand** and the link opens the same hand, with the same points, on a friend's phone. [Other links](docs/links.md) go straight to a screen.
- **Has a dragon.** Poke it, stroke it, throw it around, or drag it a tile to eat. Change its look, colors and mood, or give it orders, under **Dragon**.
- **Dresses up:** 18 themes, and six tile styles, from classic to neon, in 3D or flat.
- **Speaks your language:** English, 日本語, 简体中文 and 繁體中文. In English, yaku names can be in English, their own characters, or romanized.

## Rules

Riichi (Tenhou rules), Hong Kong, Singapore, Taiwan, Chinese official and American. Switch in **Settings**, or with the button at the top of the scoring screen.

- House rules differ, above all in Singapore and Taiwan, so check a hand you know first.
- American hands come from a yearly card, so you enter the value from your card and Chombo works out the payments.
- The game, scoreboard, reference, discard suggestions and whole-table photo are for riichi only.
- Not covered: liability payments (pao), nagashi mangan, renhou and three-player games.

See [what’s new](CHANGELOG.md) for the latest changes.

## How well does it read tiles?

It named 177 of 184 tiles (96%) correctly in public photos of real sets it was not trained on, and marked every miss as unsure.
Those photos also guided improvements, so expect a little less with your own set. **It is new and has had little use at
real tables**, so always check the tiles against your photo.

- Best: tiles flat, sharp and evenly lit, photographed from above.
- Harder: glare, blur, steep angles and unusual lettering.
- Flowers are found reliably, but the exact one is right only about two times in three. Animals are unreliable, and jokers are left out.

Did it misread your tiles? [Open an issue](https://github.com/gyng/chombo/issues) with the photo, if you're happy for it to be public.

## Build it yourself

```sh
npm install
npm run dev
```

See [docs/developing.md](docs/developing.md) for the tests, code layout and model training.

## License

MIT, apart from:

- The tile faces in `public/tiles`: CC0.
- The flower model, `public/models/flowers.onnx`: CC BY-SA 4.0, because it learned from photos under that license.
  See `vision/CREDITS.md`.
- The letter shapes in `src/callout/letters`, all from Google Fonts under the SIL Open Font License 1.1: Reggae One,
  Train One, Yuji Boku, Yuji Mai, Mochiy Pop One, Potta One, Dela Gothic One, DotGothic16, WDXL Lubrifont JP N,
  RocknRoll One, Kaisei Tokumin and Yusei Magic.
- The words called out in the game, in `src/app/calls.json`: Reggae One, SIL Open Font License 1.1.
- Noto Sans CJK and Geist Pixel in `src/ui/fonts`: SIL Open Font License 1.1.
- The voices and sounds in `public/sounds`: made with ElevenLabs, and covered by its terms rather than MIT.
- The tiles photographed in `docs/images`: from
  [Mahjong eg JP A](https://commons.wikimedia.org/wiki/File:Mahjong_eg_JP_A.jpg) by Cangjie6, CC BY-SA 4.0,
  cut out and laid on a plain background. Those pictures are CC BY-SA 4.0 too.
