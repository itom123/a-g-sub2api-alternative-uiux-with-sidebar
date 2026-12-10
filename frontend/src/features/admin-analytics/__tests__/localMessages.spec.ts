import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { monitorMessages, paymentMessages } from '../messages'

// These components use local Vue I18n scopes. The repository's global-key
// scanner cannot resolve local dictionaries, so validate those scopes here.
describe('admin analytics local translations', () => {
  const root = resolve(__dirname, '../../..')
  const scopes = [
    { messages: monitorMessages, files: ['features/admin-analytics/AdminChannelOverview.vue', 'views/admin/ChannelMonitorView.vue'] },
    { messages: paymentMessages, files: ['views/admin/orders/AdminPaymentDashboardView.vue'] },
  ]
  for (const [index, scope] of scopes.entries()) {
    it(`keeps local scope ${index} complete in English and Chinese`, () => {
      const english = Object.keys(scope.messages.en).sort()
      expect(Object.keys(scope.messages.zh).sort()).toEqual(english)
      for (const messages of [scope.messages.en, scope.messages.zh]) {
        expect(Object.values(messages).every(value => value.trim().length > 0)).toBe(true)
      }
      for (const file of scope.files) {
        const source = readFileSync(resolve(root, file), 'utf8')
        const keys = [...source.matchAll(/\blocalT\(\s*['"]([^'"]+)['"]/g)].map(match => match[1])
        expect(keys.filter(key => !english.includes(key))).toEqual([])
      }
    })
  }
})
