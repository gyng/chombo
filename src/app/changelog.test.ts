import { expect, it } from "vitest";
import changelog from "../../CHANGELOG.md?raw";

it("has a clear date and a title for every entry, newest first", () => {
  const headings = changelog.match(/^## .+$/gm) ?? [];
  expect(headings.filter((heading) => !/^## \d{4}-\d\d-\d\d: \S/.test(heading))).toEqual([]);
  const dates = headings.map((heading) => heading.slice(3, 13));
  expect(dates.length).toBeGreaterThan(0);
  expect(dates).toEqual([...new Set(dates)].sort().reverse());
});
