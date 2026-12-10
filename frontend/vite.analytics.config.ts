import { realpathSync } from 'node:fs'
import { defineConfig, mergeConfig, type UserConfigFnObject } from 'vite'
import base from './vite.config'

// Isolated worktrees may reuse the dependency directory through a junction.
// Only this synthetic acceptance server needs its resolved fonts in the allowlist.
export default defineConfig(env => mergeConfig((base as UserConfigFnObject)(env), {
  server: { fs: { allow: [process.cwd(), realpathSync('node_modules')] } },
}))
