import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { describe, expect, it } from 'vitest'

const dir = dirname(fileURLToPath(import.meta.url))
const read = (path: string) => readFileSync(resolve(dir, path), 'utf8')
// The places that used to render site_logo as an <img>. Since 6 December 2026 they draw the glitching AG mark in SVG
// (components/brand/AgGlitchMark.vue), so no configured logo URL reaches the page there at all.
const surfaces = {
  AppSidebar: read('../AppSidebar.vue'),
  AppHeader: read('../AppHeader.vue'),
  AuthLayout: read('../AuthLayout.vue'),
  // The public home is GoblinLanding (HomeView only chooses it or the administrator's own content).
  GoblinLanding: read('../../goblin/GoblinLanding.vue'),
  KeyUsageView: read('../../../views/KeyUsageView.vue'),
  LegalDocumentView: read('../../../views/public/LegalDocumentView.vue'),
  PlazaNavBar: read('../../modelPlaza/PlazaNavBar.vue'),
}

describe('site_logo sanitization', () => {
  it('the public sheet draws the mark itself', () => {
    expect(surfaces.AuthLayout).toContain('<AgGlitchMark')
  })

  it.each(Object.entries(surfaces))('%s draws its AG mark and renders no site_logo URL', (name, source) => {
    // The mark itself, or the public sheet that carries it (AuthLayout is a surface of this list). The header keeps the
    // corner free for the one mark of the shell, which is AppSidebar's (owner, 24 December 2026).
    if (name === 'AppHeader') expect(source).not.toContain('<AgGlitchMark')
    else expect(source).toMatch(/<AgGlitchMark|<AuthLayout/)
    expect(source).not.toMatch(/:src="[^"]*(siteLogo|site_logo)/)
  })

  it('anything that does render a site_logo URL still sanitizes it', () => {
    for (const source of Object.values(surfaces)) {
      for (const use of source.match(/[^\n]*(siteLogo|site_logo)[^\n]*/g) ?? []) {
        expect(use, use).toMatch(/sanitizeUrl\(|appStore\.siteLogo\s*$|siteLogo,$/)
      }
    }
  })
})
