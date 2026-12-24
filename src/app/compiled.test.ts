import { transformSync } from "@babel/core";
import { expect, it } from "vitest";
import app from "./App.tsx?raw";

// React Compiler leaves out what it can't handle without a word, and then every tap redraws the whole page.
it("compiles the main screen", () => {
  const problems: string[] = [], done: string[] = [];
  const logger = {
    logEvent: (_: unknown, event: { kind: string; fnName?: string; detail?: { reason?: string; loc?: { start?: { line: number } }; options?: { reason?: string } } }) => {
      if (event.kind === "CompileSuccess") done.push(event.fnName ?? "");
      else if (event.kind !== "CompileSkip") problems.push(`line ${event.detail?.loc?.start?.line}: ${event.detail?.reason ?? event.detail?.options?.reason}`);
    },
  };
  transformSync(app, {
    filename: "App.tsx", babelrc: false, configFile: false,
    parserOpts: { plugins: ["typescript", "jsx"] }, plugins: [["babel-plugin-react-compiler", { logger }]],
  });
  expect(problems).toEqual([]);
  expect(done).toContain("App");
}, 60_000);
