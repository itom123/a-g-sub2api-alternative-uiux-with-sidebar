/**
 * The engine as one Node module for the Go binary to embed (`backend/internal/town/engine/`).
 * Every dependency is bundled; only Node's own modules stay outside.
 */
import { defineConfig } from "vite"

export default defineConfig({
  build: {
    ssr: "src/cli.ts",
    outDir: "../backend/internal/town/engine",
    emptyOutDir: false,
    target: "node22",
    minify: true,
    sourcemap: false,
    copyPublicDir: false,
    rolldownOptions: {
      output: { entryFileNames: "engine.mjs", format: "es", inlineDynamicImports: true }
    }
  },
  ssr: { noExternal: true, target: "node" }
})
