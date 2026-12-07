import { execFileSync } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const engine = fileURLToPath(new URL('../../backend/internal/town/engine/engine.mjs', import.meta.url))
const response = JSON.parse(execFileSync(process.execPath, [engine], { input: JSON.stringify({ command: 'describe' }), encoding: 'utf8' }))
if (!response.ok || !Array.isArray(response.result?.tiers)) throw new Error('Invalid engine description')
const description = response.result
writeFileSync(new URL('../../backend/internal/town/engine/describe.json', import.meta.url), JSON.stringify(description, null, 2) + '\n')
