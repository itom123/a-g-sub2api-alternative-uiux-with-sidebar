import { computed, onBeforeUnmount, onMounted, ref } from 'vue'

/**
 * Theme-aware chart colours from the AG token set (styles/ag-system.css).
 * Series follow the 1960s Showa palette in the fixed order purple → orange → teal → coral (observe, apps, connect,
 * money); paper stays white (black in dark mode); text and grid follow ink.
 * Values fall back to the validated hexes when CSS variables are unavailable (tests, SSR).
 * The grid is recessive (owner, 5 December: grid lines were too present): about 8% ink on white, value axis only.
 */
const FALLBACK = {
  light: { ink: '#000000', ink3: '#6b6b6b', grid: '#ebebeb', surface: '#ffffff', series: ['#6a4c93', '#f9a03f', '#2a9d8f', '#e84a5f'], warn: '#c97704', crit: '#b3001b' },
  dark: { ink: '#ffffff', ink3: '#949494', grid: '#1f1f1f', surface: '#000000', series: ['#8a6cbb', '#dc8227', '#2a9d8f', '#e84a5f'], warn: '#f9a03f', crit: '#e84a5f' },
}

export interface AgChartPalette {
  dark: boolean
  ink: string
  ink3: string
  grid: string
  surface: string
  series: string[]
  /** Series colours for 1px pattern lines: orange takes its darker step on white (3:1 as a line). */
  seriesLine: string[]
  warn: string
  crit: string
}

function isDarkDocument(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
}

function readVar(style: CSSStyleDeclaration | null, name: string, fallback: string): string {
  const value = style?.getPropertyValue(name).trim()
  return value || fallback
}

export function readAgChartPalette(): AgChartPalette {
  const dark = isDarkDocument()
  const base = dark ? FALLBACK.dark : FALLBACK.light
  const style = typeof window !== 'undefined' && typeof getComputedStyle === 'function' ? getComputedStyle(document.documentElement) : null
  return {
    dark,
    ink: base.ink,
    ink3: base.ink3,
    grid: base.grid,
    surface: base.surface,
    series: [1, 2, 3, 4].map((index) => readVar(style, `--ag-series-${index}`, base.series[index - 1]!)),
    seriesLine: [1, 2, 3, 4].map((index) => readVar(style, `--ag-series-${index}-line`, index === 2 && !dark ? '#c97704' : base.series[index - 1]!)),
    warn: readVar(style, '--ag-warn', base.warn),
    crit: readVar(style, '--ag-crit', base.crit),
  }
}

/** Reactive palette that refreshes when the theme class on <html> changes. */
export function useAgChartPalette() {
  const tick = ref(0)
  let observer: MutationObserver | null = null
  onMounted(() => {
    if (typeof MutationObserver === 'undefined') return
    observer = new MutationObserver(() => { tick.value += 1 })
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  })
  onBeforeUnmount(() => observer?.disconnect())
  return computed(() => {
    void tick.value
    return readAgChartPalette()
  })
}

/**
 * Categorical colours: the four zone inks in fixed order, then ink at stepped strengths.
 * No new hues past four; the fifth category onward reads as "other" in ink.
 */
export function agSeriesColors(palette: AgChartPalette, count: number): string[] {
  const greys = palette.dark ? ['#b8b8b8', '#949494', '#707070', '#4c4c4c'] : ['#474747', '#6b6b6b', '#8f8f8f', '#b3b3b3']
  const colours = [...palette.series]
  for (let index = 0; colours.length < count; index += 1) colours.push(greys[index % greys.length]!)
  return colours.slice(0, count)
}

/** The "Other" bucket: ink at reduced strength, distinct from every series colour. */
export function agOtherColor(palette: AgChartPalette): string {
  return palette.dark ? '#707070' : '#8f8f8f'
}
