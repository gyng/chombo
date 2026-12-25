// Publish the top entry of CHANGELOG.md as a GitHub release. See docs/release-notes.md.
//   node tools/release.mjs         shows what would be published
//   node tools/release.mjs --yes   publishes it; needs the gh tool, signed in
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const [, entry] = readFileSync("CHANGELOG.md", "utf8").split(/^(?=## )/m);
const [, date, title] = entry.match(/^## (\d{4}-\d\d-\d\d): (.+)$/m);
const notes = `${entry.slice(entry.indexOf("\n")).trim()}\n\n**Open Chombo:** https://gyng.github.io/chombo/\n`;
console.log(`${date}  ${title}\n\n${notes}`);
if (process.argv.includes("--yes")) {
  const run = (command, ...args) => execFileSync(command, args, { encoding: "utf8" }).trim();
  run("git", "fetch", "-q", "origin", "main");
  const commit = run("git", "rev-parse", "HEAD");
  if (run("git", "status", "--porcelain") || commit !== run("git", "rev-parse", "origin/main")) throw new Error("Commit and push everything first.");
  console.log(execFileSync("gh", ["release", "create", date, "--target", commit, "--title", title, "--notes-file", "-"], { input: notes, encoding: "utf8" }));
}
