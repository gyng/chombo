import postcss from "postcss";
import type { Plugin } from "vite";

/**
 * Radix Themes ships the styles of every component in one file. Drop those of
 * components that are nowhere in the finished scripts, and the versions for
 * other screen widths, which this app never asks for.
 */
export const trimRadix = (): Plugin => ({
  name: "trim-radix",
  apply: "build",
  enforce: "post",
  generateBundle(_, bundle) {
    const files = Object.values(bundle);
    const scripts = files.map((file) => (file.type === "chunk" ? file.code : "")).join("\n");
    const used = new Set(scripts.match(/\brt-[A-Z]\w*/g));
    const wanted = (selector: string) =>
      !/\.(xs|sm|md|lg|xl)\\:/.test(selector) && (selector.match(/\.rt-[A-Z]\w*/g) ?? []).every((name) => used.has(name.slice(1)));
    for (const file of files) {
      if (file.type !== "asset" || !file.fileName.endsWith(".css")) continue;
      const css = postcss.parse(String(file.source));
      css.walkRules((rule) => {
        // Not the steps of an animation.
        if (rule.parent?.type === "atrule" && (rule.parent as postcss.AtRule).name.endsWith("keyframes")) return;
        const kept = rule.selectors.filter(wanted);
        if (kept.length === 0) rule.remove();
        else if (kept.length < rule.selectors.length) rule.selectors = kept;
      });
      css.walkAtRules(/^(media|supports|layer)$/, (at) => { if (at.nodes?.length === 0) at.remove(); });
      file.source = css.toString();
    }
  },
});
