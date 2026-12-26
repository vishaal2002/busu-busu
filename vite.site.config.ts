import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/** The website. Same creature, same room, its own page. */
export default defineConfig({
  root: "site",
  base: "/busu-busu/",
  // Its own, so the app and the website can run at the same time.
  cacheDir: "../node_modules/.vite-site",
  plugins: [react()],
  clearScreen: false,
  server: { port: 5180, strictPort: true },
  preview: { port: 5180, strictPort: true },
  build: { outDir: "../dist-site", emptyOutDir: true },
});
