import basicSsl from "@vitejs/plugin-basic-ssl";
import babel from "@rolldown/plugin-babel";
import react, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { trimRadix } from "./tools/trim-css";

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works from any folder of a static host.
  base: "./",
  worker: { format: "es" },
  // Phones only open the camera on a secure page, so `npm run phone` signs its own.
  plugins: [react(), babel({ presets: [reactCompilerPreset()] }), trimRadix(), ...(mode === "phone" ? [basicSsl()] : [])],
}));
