import assert from 'node:assert/strict'
import { test } from 'node:test'
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkAndRemoveBuildManifest, checkPaymentIsolation, checkOnDemandChunks } from './check-payment-isolation.mjs'

function fixture() {
  const manifest = {
    '_chart.js': { file: 'assets/vendor-chart-def.js' },
    '_xlsx.js': { file: 'assets/vendor-xlsx-def.js' },
    'src/views/user/DashboardView.vue': { file: 'assets/dashboard.js', imports: ['_chart.js'] },
    'src/views/admin/UsageView.vue': { file: 'assets/usage.js', dynamicImports: ['_xlsx.js'] },
    'src/views/user/KeysView.vue': { file: 'assets/keys.js', imports: ['_shared.js'] },
    'src/views/admin/AccountsView.vue': { file: 'assets/accounts.js', imports: ['_shared.js'] },
    '_shared.js': { file: 'assets/shared.js' },
    '_airwallex.js': { file: 'assets/vendor-airwallex-abc.js' },
    '_stripe.js': { file: 'assets/vendor-stripe-def.js' },
  }
  for (const root of [
    'index.html',
    'src/views/auth/LoginView.vue',
    'src/views/auth/DesktopAuthorizeView.vue',
    'src/views/auth/ResetPasswordView.vue',
    'src/views/user/HarnessView.vue',
  ]) manifest[root] = { file: 'assets/page.js', imports: ['_shared.js'] }
  manifest['src/views/user/AirwallexPaymentView.vue'] = { file: 'assets/airwallex.js', dynamicImports: ['_airwallex.js'] }
  manifest['src/views/user/StripePaymentView.vue'] = { file: 'assets/stripe.js', dynamicImports: ['_stripe.js'] }
  manifest['index.html'].dynamicImports = Object.keys(manifest).filter((key) => key.endsWith('.vue'))
  return manifest
}

test('lazy payment routes do not make the SDKs eager', () => {
  assert.doesNotThrow(() => checkPaymentIsolation(fixture()))
})
for (const [sdk, key] of [['airwallex', '_airwallex.js'], ['stripe', '_stripe.js']]) {
  test(`rejects an eager transitive ${sdk} import from shared code`, () => {
    const manifest = fixture()
    manifest['_shared.js'].imports = [key]
    assert.throws(() => checkPaymentIsolation(manifest), new RegExp(`index.html eagerly loads the ${sdk} SDK`))
  })
}
test('rejects authorization-only leakage even if bootstrap is clean', () => {
  const manifest = fixture()
  manifest['src/views/auth/DesktopAuthorizeView.vue'].imports.push('_airwallex.js')
  assert.throws(() => checkPaymentIsolation(manifest), /DesktopAuthorizeView.vue eagerly loads the airwallex SDK/)
})
test('requires payment functionality and complete manifest roots', () => {
  const manifest = fixture()
  delete manifest['src/views/user/AirwallexPaymentView.vue'].dynamicImports
  assert.throws(() => checkPaymentIsolation(manifest), /lost its airwallex SDK/)
  delete manifest['src/views/auth/ResetPasswordView.vue']
  assert.throws(() => checkPaymentIsolation(manifest), /Missing manifest entry/)
})

test('removes the private manifest only after validating the build graph', () => {
  const directory = mkdtempSync(join(tmpdir(), 'ag-manifest-'))
  const path = join(directory, 'manifest.json')
  try {
    const manifest = fixture()
    manifest['_shared.js'].imports = ['_airwallex.js']
    writeFileSync(path, JSON.stringify(manifest))
    assert.throws(() => checkAndRemoveBuildManifest(path), /eagerly loads/)
    assert(existsSync(path), 'failed build remains inspectable')
    writeFileSync(path, JSON.stringify(fixture()))
    checkAndRemoveBuildManifest(path)
    assert(!existsSync(path), 'passing build must not embed the manifest')
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})

test('charts and spreadsheet export stay off the login, keys and account list paths', () => {
  const manifest = fixture()
  assert.doesNotThrow(() => checkOnDemandChunks(manifest))
  manifest['_shared.js'].imports = ['_chart.js']
  assert.throws(() => checkOnDemandChunks(manifest), /eagerly loads chart/)
  manifest['_shared.js'].imports = ['_xlsx.js']
  assert.throws(() => checkOnDemandChunks(manifest), /eagerly loads xlsx/)
  manifest['_shared.js'].imports = []
  manifest['src/views/admin/UsageView.vue'].imports = ['_xlsx.js']
  assert.throws(() => checkOnDemandChunks(manifest), /Only export/)
})

test('the account route guard also checks generated entry keys', () => {
  const manifest = fixture()
  delete manifest['src/views/admin/AccountsView.vue']
  assert.throws(() => checkOnDemandChunks(manifest), /one account list route/)
  const entry = { name: 'AccountsView', isDynamicEntry: true, file: 'assets/AccountsView-hash.js' }
  manifest['_AccountsView-hash.js'] = entry
  manifest['_AccountsView-style.js'] = { file: 'assets/AccountsView-hash.css' }
  assert.doesNotThrow(() => checkOnDemandChunks(manifest))
  entry.imports = ['_chart.js']
  assert.throws(() => checkOnDemandChunks(manifest), /AccountsView-hash.js eagerly loads chart/)
})
