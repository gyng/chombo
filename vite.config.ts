import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ mode }) => ({
  // Relative paths, so the build works from any folder of a static host.
  base: "./",
  worker: { format: "es" },
  // Phones only open the camera on a secure page, so `npm run phone` signs its own.
  plugins: [react(), ...(mode === "phone" ? [basicSsl()] : [])],
}));
