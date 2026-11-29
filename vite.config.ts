import { defineConfig } from "vite";

export default defineConfig({
  // Relative base so the build runs from itch.io, a Steam wrapper or any subfolder.
  base: "./",
  build: { target: "es2022" },
});
