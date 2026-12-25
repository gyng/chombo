import basicSsl from "@vitejs/plugin-basic-ssl";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { defineConfig } from "vite";
import { offline } from "./tools/offline";
import { trimRadix } from "./tools/trim-css";

const models = createHash("sha256");
for (const name of readdirSync("public/models").sort()) models.update(readFileSync(`public/models/${name}`));

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works from any folder of a static host.
  base: "./",
  // Changes with the models, so an old one kept by the browser is never used with newer code.
  define: { __MODELS__: JSON.stringify(models.digest("hex").slice(0, 10)) },
  // The title is the first thing to show, so its small fonts come with the styles. Undefined leaves the rest to the usual limit.
  build: { assetsInlineLimit: (file) => (file.includes("GeistPixel") ? true : undefined) },
  worker: { format: "es" },
  // Phones only open the camera on a secure page, so `npm run phone` signs its own.
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), trimRadix(), offline(), ...(mode === "phone" ? [basicSsl()] : [])],
}));
