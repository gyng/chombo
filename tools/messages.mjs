// Every text a translation needs, found in the source.
//   node tools/messages.mjs           counts them, and what each language lacks
//   node tools/messages.mjs ja        starts src/i18n/ja.json, or adds what is new and drops what is gone. "" still needs translating
import { existsSync, globSync, readFileSync, writeFileSync } from "node:fs";
import { parseSync, traverse } from "@babel/core";

const read = (file) => readFileSync(file, "utf8");
const found = new Set();
const sentence = (text) => /^[A-Z0-9“].*[a-z]/.test(text);
const literals = (node) => node.type === "StringLiteral" ? [node.value]
  : node.type === "ConditionalExpression" ? [...literals(node.consequent), ...literals(node.alternate)]
  : node.type === "ArrayExpression" ? node.elements.flatMap(literals)
  : ["TSNonNullExpression", "MemberExpression"].includes(node.type) ? literals(node.expression ?? node.object) : [];

for (const file of globSync("src/**/*.{ts,tsx}")) {
  if (/\.test\.ts/.test(file)) continue;
  // The rules are written in English and translated where they are shown.
  const rules = /[\\/](score|rulesets)[\\/]/.test(file);
  traverse(parseSync(read(file), { filename: file, babelrc: false, configFile: false, parserOpts: { plugins: ["typescript", "jsx"] } }), {
    CallExpression({ node }) {
      const [first] = node.arguments;
      if (node.callee.name === "t" && first) for (const text of literals(first)) found.add(text);
    },
    StringLiteral({ node, parentPath }) {
      if (rules && sentence(node.value) && !parentPath.isTSLiteralType() && !parentPath.isImportDeclaration()) found.add(node.value);
    },
  });
}
for (const line of read("src/look/regional-names.txt").split(/\r?\n/)) if (line && !line.startsWith("[")) found.add(line.split("|")[0]);
for (const [, english] of read("src/look/names.ts").matchAll(/\[("(?:[^"\\]|\\.)+"), "[^"]*", "[^"]*"\]/g)) found.add(JSON.parse(english));

const all = [...found].filter(Boolean).sort((a, b) => a.localeCompare(b, "en"));
const wanted = process.argv[2];
if (wanted) {
  const file = `src/i18n/${wanted}.json`, old = existsSync(file) ? JSON.parse(read(file)) : {};
  writeFileSync(file, `${JSON.stringify(Object.fromEntries(all.map((text) => [text, old[text] ?? ""])), null, 2)}\n`);
}
console.log(`${all.length} texts, ${all.join(" ").split(/\s+/).length} words`);
for (const file of globSync("src/i18n/*.json")) {
  const texts = JSON.parse(read(file));
  console.log(`${file}: ${all.filter((text) => !texts[text]).length} to translate, ${Object.keys(texts).filter((text) => !found.has(text)).length} no longer used`);
}
