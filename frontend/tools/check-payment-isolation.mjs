import assert from 'node:assert/strict'
import { readFileSync, unlinkSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

const protectedEntries = [
  'index.html',
  'src/views/auth/LoginView.vue',
  'src/views/auth/DesktopAuthorizeView.vue',
  'src/views/auth/ResetPasswordView.vue',
  'src/views/user/HarnessView.vue',
]
const paymentEntries = {
  airwallex: 'src/views/user/AirwallexPaymentView.vue',
  stripe: 'src/views/user/StripePaymentView.vue',
}

function closure(manifest, root, includeDynamic = false, seen = new Set()) {
  if (seen.has(root)) return seen
  const chunk = manifest[root]
  assert(chunk, `Missing manifest entry: ${root}`)
  seen.add(root)
  const imports = [...(chunk.imports ?? []), ...(includeDynamic ? chunk.dynamicImports ?? [] : [])]
  for (const dependency of imports) closure(manifest, dependency, includeDynamic, seen)
  return seen
}

// Follow the built static import graph, rather than assuming a source-level
// dynamic import survived Rollup's manual chunk dependency merging.
export function checkPaymentIsolation(manifest) {
  for (const [sdk, paymentEntry] of Object.entries(paymentEntries)) {
    const vendorKeys = Object.keys(manifest).filter((key) =>
      new RegExp(`(?:^|/)vendor-${sdk}-[^/]+\\.js$`).test(manifest[key].file),
    )
    assert.equal(vendorKeys.length, 1, `Expected one isolated ${sdk} SDK chunk`)
    const vendorKey = vendorKeys[0]
    for (const root of protectedEntries) {
      assert(!closure(manifest, root).has(vendorKey), `${root} eagerly loads the ${sdk} SDK`)
    }
    assert(closure(manifest, paymentEntry, true).has(vendorKey), `${paymentEntry} lost its ${sdk} SDK`)
  }
}

// Vite's source-to-chunk manifest is a build input, not a public asset. Only
// remove it after the graph check passes, leaving failed builds inspectable.
export function checkAndRemoveBuildManifest(path) {
  checkPaymentIsolation(JSON.parse(readFileSync(path, 'utf8')))
  unlinkSync(path)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const path = process.argv[2] ?? new URL('../../backend/internal/web/dist/.vite/manifest.json', import.meta.url)
  checkAndRemoveBuildManifest(path)
  console.log('Payment SDKs are isolated from bootstrap, login, authorization, reset and Harness entries.')
}
