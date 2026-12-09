import { describe, expect, it } from 'vitest'
import { mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import type { Region } from '@/api/town'
import TownRegionMap from '../TownRegionMap.vue'
import { boxesOverlap, labelBox, labelWidth, type LabelPlace } from '../town'
import regionThriving from './fixtures/region-as-thriving.json'
import regionFamine from './fixtures/region-as-famine.json'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const render = (region: unknown) => mount(TownRegionMap, { props: { region: region as Region }, global: { plugins: [i18n] }, attachTo: document.body })

describe('TownRegionMap', () => {
  it("marks only the customer's own town, by the server's flag", async () => {
    const wrapper = render(regionThriving)
    const region = regionThriving as unknown as Region
    expect(wrapper.findAll('[data-testid="town-region-mine"]')).toHaveLength(1)
    expect(wrapper.findAll('[data-testid="town-region-town"]')).toHaveLength(region.towns.length - 1)
    const label = wrapper.find('.ag-region-label[data-mine]')
    expect(label.text()).toBe(`你的${region.towns.find((town) => town.mine)!.name}`)
    wrapper.unmount()
  })

  it('is the same region seen from another town: the other town is now the marked one', () => {
    const thriving = render(regionThriving)
    const famine = render(regionFamine)
    const mineThere = (regionFamine as unknown as Region).towns.find((town) => town.mine)!.name
    expect(famine.find('.ag-region-label[data-mine]').text()).toBe(`你的${mineThere}`)
    expect(thriving.find('.ag-region-label[data-mine]').text()).not.toBe(`你的${mineThere}`)
    thriving.unmount()
    famine.unmount()
  })

  it("tells a stranger's town by name, tier and condition only", async () => {
    const wrapper = render(regionThriving)
    const other = (regionThriving as unknown as Region).towns.find((town) => !town.mine)!
    const marker = wrapper.findAll('[data-testid="town-region-town"]').find((node) => node.attributes('aria-label')?.startsWith(other.name))!
    await marker.trigger('focus')
    const tip = wrapper.get('[data-testid="town-region-tip"]')
    expect(tip.text()).toContain(other.name)
    expect(tip.text()).toContain('聚落')
    // Only the map's own facts (its square and distance): never money, and never the other town's homes.
    expect(tip.text()).not.toMatch(/¥|户/)
    expect(JSON.stringify(regionThriving.towns.filter((town) => !town.mine))).not.toContain('homes')
    wrapper.unmount()
  })

  it("draws the customer's own links by how the officials get on, and says it in a neighbour's tooltip", async () => {
    const wrapper = render(regionThriving)
    const mineLinks = wrapper.findAll('.ag-region-link[data-mine]')
    expect(mineLinks.map((link) => link.attributes('data-relation')).sort()).toEqual(['acquainted', 'distant', 'distant'])
    const base = regionThriving as unknown as Region
    const mineId = base.towns.find((town) => town.mine)!.id
    const twinned = { ...base, relations: base.relations!.map((r) => (r.a === mineId || r.b === mineId ? { ...r, relation: { score: 90, level: 'twinned' } } : r)) }
    const both = render(twinned)
    // Twinned: two fine lines per link, never one heavy bar.
    expect(both.findAll('.ag-region-link-twin')).toHaveLength(6)
    expect(both.findAll('.ag-region-link[data-relation="twinned"]')).toHaveLength(0)
    both.unmount()
    const neighbour = wrapper.findAll('[data-testid="town-region-town"]').find((node) => node.attributes('aria-label')?.includes('邻居'))!
    expect(neighbour.attributes('aria-label')).toMatch(/邻居 · (疏远|相识)$/)
    await neighbour.trigger('focus')
    expect(wrapper.get('[data-testid="town-region-tip"]').text()).toMatch(/邻居 · (疏远|相识)/)
    wrapper.unmount()
  })

  it('describes your own town under the map until another is pointed at, and never covers the map', async () => {
    const wrapper = render(regionThriving)
    const readout = wrapper.get('[data-testid="town-region-tip"]')
    expect(readout.text()).toContain('你的')
    expect(wrapper.find('.ag-region-board [data-testid="town-region-tip"]').exists()).toBe(false)
    await wrapper.findAll('[data-testid="town-region-town"]')[0].trigger('mouseenter')
    expect(wrapper.get('[data-testid="town-region-tip"] strong').text()).not.toContain('你的')
    // Another town says how far it is from yours, in the map's own unit (cells), never kilometres.
    expect(wrapper.get('[data-testid="town-region-distance"]').text()).toMatch(/^与你相距 [\d.]+ 格$/)
    wrapper.unmount()
  })

  it("keeps a troubled town's signal inside the frame and clear of every name", () => {
    const region = {
      enabled: true, size: 48, relations: [], news: [],
      towns: [
        { id: 'mine', name: '石原屯', tier: 0, condition: 'thriving', x: 20, y: 30, size: 1, mine: true },
        { id: 'top', name: '碧川屯', tier: 0, condition: 'famine', x: 24, y: 0, size: 1, mine: false },
        { id: 'east', name: '桑湖屯', tier: 0, condition: 'hungry', x: 47, y: 20, size: 1, mine: false },
      ],
      links: [['mine', 'top'], ['mine', 'east']],
    }
    const wrapper = render(region)
    // The board is 480px for 48 cells in the test (10px a cell).
    const crit = wrapper.get('.ag-map-signal[data-tone="crit"] rect')
    const critBox = { x: Number(crit.attributes('x')) * 10, y: Number(crit.attributes('y')) * 10, w: 12, h: 12 }
    // The famine town sits on the top row: its crossed square drops below the seal rather than leave the frame.
    expect(critBox.y).toBeGreaterThanOrEqual(0)
    // The hungry town sits on the right rim: its triangle moves to the seal's left.
    const numbers = [...wrapper.get('path.ag-map-signal[data-tone="warn"]').attributes('d')!.matchAll(/-?[\d.]+/g)].map((match) => Number(match[0]))
    const xs = [numbers[0]!, numbers[2]!, numbers[4]!]
    const ys = [numbers[1]!, numbers[3]!]
    expect(Math.max(...xs)).toBeLessThanOrEqual(48)
    const warnBox = { x: Math.min(...xs) * 10, y: Math.min(...ys) * 10, w: (Math.max(...xs) - Math.min(...xs)) * 10, h: (Math.max(...ys) - Math.min(...ys)) * 10 }
    const at = (style: string, side: 'left' | 'top') => parseFloat(style.match(side === 'left' ? /left: ([\d.-]+)%/ : /top: ([\d.-]+)%/)![1]!)
    const names = wrapper.findAll('.ag-region-label').map((node) => labelBox({ text: node.text(), place: node.attributes('data-place') as LabelPlace, left: at(node.attributes('style')!, 'left'), top: at(node.attributes('style')!, 'top') }, 480))
    expect(names).toHaveLength(3)
    for (const name of names) {
      expect(boxesOverlap(name, critBox)).toBe(false)
      expect(boxesOverlap(name, warnBox)).toBe(false)
    }
    wrapper.unmount()
  })

  it("prints a chosen town's link lengths without stacking one on another", async () => {
    // Three neighbours almost in line east of the chosen town: their links' middles crowd one spot.
    const region = {
      enabled: true, size: 48, relations: [], news: [],
      towns: [
        { id: 'mine', name: '石原屯', tier: 0, condition: 'thriving', x: 6, y: 24, size: 1, mine: true },
        { id: 'a', name: '碧川屯', tier: 0, condition: 'thriving', x: 30, y: 21, size: 1, mine: false },
        { id: 'b', name: '桑湖屯', tier: 0, condition: 'thriving', x: 31, y: 25, size: 1, mine: false },
        { id: 'c', name: '银山屯', tier: 0, condition: 'thriving', x: 30, y: 29, size: 1, mine: false },
      ],
      links: [['mine', 'a'], ['mine', 'b'], ['mine', 'c']],
    }
    const wrapper = render(region)
    await wrapper.get('[data-testid="town-region-mine"]').trigger('click')
    const lengths = wrapper.findAll('.ag-map-distance').map((node) => {
      const style = node.attributes('style')!
      const left = parseFloat(style.match(/left: ([\d.-]+)%/)![1]!) * 4.8
      const top = parseFloat(style.match(/top: ([\d.-]+)%/)![1]!) * 4.8
      const w = labelWidth(node.text())
      return { x: left - w / 2, y: top - 9.5, w, h: 19 }
    })
    expect(lengths.length).toBeGreaterThan(0)
    for (let i = 0; i < lengths.length; i++) for (let j = i + 1; j < lengths.length; j++) expect(boxesOverlap(lengths[i]!, lengths[j]!)).toBe(false)
    wrapper.unmount()
  })

  it("draws the customer's own links in ink and names its neighbours", () => {
    const wrapper = render(regionThriving)
    expect(wrapper.findAll('.ag-region-link[data-mine]').length).toBeGreaterThan(0)
    expect(wrapper.findAll('.ag-region-label').length).toBeGreaterThan(1)
    expect(wrapper.find('ul.sr-only').findAll('li')).toHaveLength((regionThriving as unknown as Region).towns.length)
    wrapper.unmount()
  })
  it('marks each town’s leaning in the campaign, and pairs that broke off or turned hostile', async () => {
    const base = regionThriving as unknown as Region
    const [a, b] = base.links[0]!
    const region: Region = {
      ...base,
      towns: base.towns.map((town, i) => ({ ...town, leaning: { fervour: i % 2 ? 75 : 20, alignment: i % 2 ? 60 : -45 } })),
      relations: [{ a, b, relation: { score: -70, level: 'strained' }, severed: true, hostile: true }, ...(base.relations ?? []).filter((r) => !(r.a === a && r.b === b))],
    }
    const wrapper = render(region)
    const pips = wrapper.findAll('svg.ag-region-map circle.ag-map-leaning')
    expect(pips.length).toBe(base.towns.length)
    expect(new Set(pips.map((p) => p.attributes('data-side')))).toEqual(new Set(['radical', 'conservative']))
    expect(wrapper.findAll('.ag-region-link[data-severed]').length).toBe(1)
    expect(wrapper.findAll('.ag-region-link[data-hostile]').length).toBe(1)
    expect(wrapper.text()).toContain('断交')
    expect(wrapper.text()).toContain('敌对')
    wrapper.unmount()
  })
  it('marks today’s events at each town and keys twelve levels once a town stands past 城市', () => {
    const base = regionThriving as unknown as Region
    const region: Region = {
      ...base,
      towns: base.towns.map((town, i) => ({ ...town, tier: i === 0 ? 9 : town.tier, events: i === 0 ? ['fighting', 'rally'] : i === 1 ? ['parade'] : undefined })),
    }
    const wrapper = render(region)
    const marks = wrapper.findAll('svg.ag-region-map [data-testid="town-region-event"]')
    expect(marks.map((m) => m.attributes('data-kind'))).toEqual(['fighting', 'gathering'])
    expect(wrapper.findAll('.ag-map-key-symbol')).toHaveLength(12)
    expect(wrapper.text()).toContain('巨构都市')
    expect(wrapper.text()).toContain('今日集会、游行或批斗')
    wrapper.unmount()
    const quiet = render(regionThriving)
    expect(quiet.findAll('.ag-map-key-symbol')).toHaveLength(4)
    expect(quiet.find('[data-testid="town-region-event"]').exists()).toBe(false)
    quiet.unmount()
  })
})
