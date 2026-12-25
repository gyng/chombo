# Translating Chombo

Chombo is in English, Japanese, and Simplified and Traditional Chinese. The last three are drafts that nobody who plays in them has checked yet. Corrections go straight into the files in `src/i18n`.

## Add a language

1. `node tools/messages.mjs ja` writes `src/i18n/ja.json`, with every English text and an empty place for its translation. Run it again later to add new texts and drop old ones.
2. Fill the places in. Anything left empty is shown in English. Keep values such as `{count}` as they are, in any order.
3. Where the word depends on a number, give each form the language has instead of one text:
   `"{count} games": { "one": "{count} gra", "few": "{count} gry", "many": "{count} gier", "other": "{count} gry" }`
4. Chinese and Japanese need their characters in the fonts. For letters or characters not used before, run `python tools/make_fonts.py`. A unit test fails if you forget.
5. Have somebody who plays in that language read it. Mahjong words rarely translate one for one.

The language then appears in Settings by itself.

## Write text in the code

- Put every text through `t` from `src/i18n/i18n.ts`: `t("Remove {tile}", { tile })`. The English is the key.
- Write whole sentences. Pieces joined together can't be reordered.
- For a number, `t("{count} tiles", { count, one: "{count} tile" })`.
- `t` works anywhere, even outside React, because changing language loads the page again.
- The rules in `src/score` and `src/rulesets` stay in plain English, and go through `t` where they are shown.
- `node tools/check-languages.mjs` opens the main screens in every language, and finds anything cut off or still in English.
- `node tools/check-translatable.mjs` opens the main screens and lists any text that skipped `t`.

## What is not translated

- **Names of hands** have their own setting, because players choose how they say them whatever language they read. They are in `src/look/names.ts` and `src/look/regional-names.txt`. Only their English goes through `t`.
- **Win callouts:** the big letters and the voices are Japanese on purpose.
- **The page's title and description** for search engines, in `index.html`, and `CHANGELOG.md`.
