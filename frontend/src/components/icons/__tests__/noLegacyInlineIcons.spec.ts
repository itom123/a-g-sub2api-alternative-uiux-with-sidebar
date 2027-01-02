import { describe, expect, it } from 'vitest'

// Interface glyphs must come from <Icon> (iconPaths.ts) so every screen shows the
// current A.G. drawing. Inline <svg> is only allowed for brand marks,
// chart textures and the few data graphics listed below.
const sources = import.meta.glob('/src/**/*.vue', { query: '?raw', import: 'default', eager: true }) as Record<string, string>

const brandFiles = [
  'components/common/PlatformIcon.vue', 'components/common/ModelIcon.vue', 'components/common/GrokFreeIcon.vue',
  'components/auth/GitHubMark.vue', 'components/auth/GoogleMark.vue',
  'components/auth/LinuxDoOAuthSection.vue', 'components/auth/DingTalkOAuthSection.vue', 'views/user/StripePaymentView.vue',
  'components/icons/Icon.vue',
  // The glitching AG mark is the brand mark itself, drawn frame by frame (owner, 6 December 2026).
  'components/brand/AgGlitchMark.vue',
]
const allowedMarkers = [
  '<pattern', 'd="M0 6H24"', // chart textures and legend line samples
  ':d="ringPath"', 'class="progress-ring"', // data gauges
  'class="ag-signal"', // a status signal head: one lamp is filled in a signal colour, which a stroke-only <Icon> cannot draw
]

function templateOf(source: string) {
  return source.replace(/<script\b[\s\S]*?<\/script>/g, '').replace(/<style\b[\s\S]*?<\/style>/g, '')
}

function isComparisonDataSvg(path: string, svg: string) {
  // PR100's projected price profiles are data geometry. Allow only that plot's
  // root; other SVGs in the same component still go through the icon audit.
  const root = svg.slice(0, svg.indexOf('>') + 1)
  return path.endsWith('/features/pricing-comparison/PriceComparisonExplorer.vue')
    && root.includes('class="cmp-canvas"') && root.includes('data-testid="comparison-chart"')
}

/** The rulers, dials, clocks and wires of the model pages are drawn from prices, states and test results; their glyphs stay <Icon>. */
function isInstrumentPlot(path: string, svg: string) {
  return /\/features\/(model-instruments|model-check)\//.test(path) && /^<svg class="ins-plot"/.test(svg)
}

describe('interface icons', () => {
  it('keeps ordinary glyphs and other components outside the data-plot exception', () => {
    const path = '/src/features/pricing-comparison/PriceComparisonExplorer.vue'
    const plot = '<svg class="cmp-canvas" data-testid="comparison-chart"><path /></svg>'
    expect(isComparisonDataSvg(path, plot)).toBe(true)
    expect(isComparisonDataSvg(path, '<svg viewBox="0 0 24 24"><path /></svg>')).toBe(false)
    expect(isComparisonDataSvg('/src/components/common/Button.vue', plot)).toBe(false)
    expect(isComparisonDataSvg(path, '<svg><g class="cmp-canvas" data-testid="comparison-chart" /></svg>')).toBe(false)
    expect(isInstrumentPlot('/src/features/model-instruments/views/PlazaRuler.vue', '<svg class="ins-plot"><path /></svg>')).toBe(true)
    expect(isInstrumentPlot('/src/features/model-instruments/views/PlazaRuler.vue', '<svg viewBox="0 0 24 24"><path /></svg>')).toBe(false)
    expect(isInstrumentPlot('/src/features/model-check/CheckBoard.vue', '<svg class="ins-plot"><path /></svg>')).toBe(true)
    expect(isInstrumentPlot('/src/components/common/Button.vue', '<svg class="ins-plot"><path /></svg>')).toBe(false)
  })

  it('uses the shared loading symbol for pending actions and page loads', () => {
    const legacy = Object.entries(sources).filter(([, source]) =>
      /<(?:div|span)\b[^>]*\bclass="[^"]*\banimate-spin\b[^"]*"/.test(templateOf(source))
    )
    expect(legacy.map(([path]) => path)).toEqual([])
  })

  it('uses the canonical Icon component instead of inline SVG glyphs', () => {
    const offenders: string[] = []
    for (const [path, source] of Object.entries(sources)) {
      if (brandFiles.some(file => path.endsWith(file))) continue
      for (const svg of templateOf(source).match(/<svg\b[\s\S]*?<\/svg>/g) ?? []) {
        if (isComparisonDataSvg(path, svg) || isInstrumentPlot(path, svg) || allowedMarkers.some(marker => svg.includes(marker))) continue
        offenders.push(`${path}: ${svg.slice(0, 120).replace(/\s+/g, ' ')}`)
      }
    }
    expect(offenders).toEqual([])
  })
})
