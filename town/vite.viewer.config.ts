/**
 * The viewer as an ES module AG's page loads on demand (`/town-viewer/viewer.js` and its chunks). Built by
 * this package's own toolchain (Vite 8, TypeScript 7), so AG's frontend build never compiles it.
 */
import { copyFileSync } from "node:fs"
import { defineConfig, type Plugin } from "vite"

// Not /town: that is the page's own route, and a folder of the same name would shadow it.
const out = "../frontend/public/town-viewer"

/** Apache-2.0 §4(d): the built viewer carries Inkline's LICENSE and NOTICE. */
const notice = (): Plugin => ({
  name: "ag-town-notice",
  closeBundle() {
    copyFileSync("inkline/LICENSE", `${out}/LICENSE`)
    copyFileSync("inkline/NOTICE", `${out}/NOTICE`)
  }
})

export default defineConfig({
  publicDir: false,
  define: { "import.meta.env.DEV": "false" },
  plugins: [notice()],
  build: {
    outDir: out,
    emptyOutDir: true,
    target: "es2022",
    minify: true,
    sourcemap: false,
    lib: { entry: "src/viewer.ts", formats: ["es"], fileName: () => "viewer.js" },
    rolldownOptions: {
      output: { chunkFileNames: "chunks/[name]-[hash].js", assetFileNames: "assets/[name]-[hash][extname]" }
    }
  }
})
