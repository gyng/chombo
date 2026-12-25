# Writing the release notes

[CHANGELOG.md](../CHANGELOG.md) is what players read, and the app links to it. The git history is for developers.
Every push to `main` goes live, so releases are named by date instead of by version number.

## When

- **With the change.** If a player would notice it, add it in the same commit, under today's date. Start a new date at the top if there isn't one.
- **Not for** refactoring, tests, tools, or faults that never went live.
- **A GitHub release** for a day worth telling people about: `node tools/release.mjs`. It publishes the top entry as it stands, so read it through first.

## How

1. **Start with a title and a sentence or two** saying what is best about it. Many people read nothing else.
2. **Group by what people do,** such as "Score a hand" or "Run a whole game", and put the biggest first. Not by "Added, Changed, Fixed", by commit or by part of the code.
3. **Lead each point with what they can do now,** in bold, then how. One idea each.
4. **Merge related changes.** Five commits about one screen are one point.
5. **Say what was wrong** when something is fixed: "Clear no longer loses your dora", never "Bug fixes and improvements".
6. **Put what needs action first,** such as a changed score, a moved button or something removed. If a score was wrong, say which hands and what they should have been.
7. **Be honest** under "Good to know": limits, and what hasn't been tested. Only give numbers that were measured.
8. **Use the words on the screen,** and no file names, libraries or commit numbers.

Small days need only a title and a few points, with no groups. Aim for a minute's reading.

```md
## 2026-01-31: Two winners, one discard

You can now record a double ron, the most asked for thing at real tables.

- **Record two winners.** After choosing who threw the tile, tap everyone who won.
- **Honba is right after an aborted hand.** It used to go back to zero.
```

## Where this comes from

- [Keep a Changelog](https://keepachangelog.com/en/1.1.0/): written for people, newest first, clear dates, never a dump of commits. We group by theme instead of by its types of change.
- [ProductPlan](https://www.productplan.com/learn/release-notes-best-practices): plain language, and nothing vague.
- GitHub's [generated notes](https://docs.github.com/en/repositories/releasing-projects-on-github/automatically-generated-release-notes) list merged pull requests. We mostly push straight to `main`, so they would miss nearly everything.
