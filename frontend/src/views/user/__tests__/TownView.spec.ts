import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import thriving from '@/components/town/__tests__/fixtures/town-thriving.json'
import famine from '@/components/town/__tests__/fixtures/town-famine.json'
import founding from '@/components/town/__tests__/fixtures/town-founding.json'
import disabled from '@/components/town/__tests__/fixtures/town-disabled.json'
import neverUsed from '@/components/town/__tests__/fixtures/town-never-used.json'
import recovering from '@/components/town/__tests__/fixtures/town-recovering.json'
import regionThriving from '@/components/town/__tests__/fixtures/region-as-thriving.json'
import regionFamine from '@/components/town/__tests__/fixtures/region-as-famine.json'
import dealings from '@/components/town/__tests__/fixtures/dealings.json'

const api = vi.hoisted(() => ({ getTown: vi.fn(), getTownSave: vi.fn(), getRegion: vi.fn(), putTownPicture: vi.fn(), getTownPicture: vi.fn(), getDealings: vi.fn(), sendAid: vi.fn(), sendGift: vi.fn(), offerBarter: vi.fn(), answerOffer: vi.fn() }))
vi.mock('@/api/town', () => api)
const viewer = vi.hoisted(() => ({
  mountTown: vi.fn(),
  instance: { setSave: vi.fn(), setSpeed: vi.fn(), overview: vi.fn(), zoomIn: vi.fn(), zoomOut: vi.fn(), turn: vi.fn(), camera: vi.fn(), setWeather: vi.fn(), picture: vi.fn(), destroy: vi.fn(), ledger: vi.fn(), policy: vi.fn(), select: vi.fn() },
}))
vi.mock('@/components/town/town', async (original) => ({
  ...(await original<typeof import('@/components/town/town')>()),
  loadViewer: () => Promise.resolve({ mountTown: viewer.mountTown }),
}))

import TownView from '../TownView.vue'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const render = () => mount(TownView, { global: { plugins: [i18n], stubs: { AppLayout: { template: '<main><slot /></main>' } } } })

beforeEach(() => {
  vi.clearAllMocks()
  api.getTownSave.mockResolvedValue('{"format":"inkline-town"}')
  api.putTownPicture.mockResolvedValue(undefined)
  api.getDealings.mockResolvedValue(structuredClone(dealings))
  viewer.instance.ledger.mockReturnValue(null)
  viewer.instance.policy.mockReturnValue(null)
  viewer.instance.picture.mockResolvedValue(new Blob(['x'], { type: 'image/jpeg' }))
  viewer.instance.camera.mockReturnValue({ zoom: 1, minZoom: 0.35, maxZoom: 4 })
  viewer.mountTown.mockImplementation(async (_el: HTMLElement, options: { onReady?: () => void }) => {
    setTimeout(() => options.onReady?.(), 0)
    return viewer.instance
  })
})
afterEach(() => vi.useRealTimers())

describe('TownView', () => {
  it("shows the customer's own town: solid seal, name, rank, granary and stats, and no money", async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[data-testid="town-name"]').text()).toBe('石原屯')
    expect(wrapper.find('[data-testid="town-head"] .ag-seal[data-mine]').exists()).toBe(true)
    // The one message first; the numbers are in the town's own unit, never yuan.
    expect(wrapper.get('[data-testid="town-message"]').text()).toBe('持续使用 AG，你的小镇就会成长')
    expect(wrapper.get('[data-testid="town-points"]').text()).toBe('累计 52 工分 · 今天还没有用 AG')
    expect(wrapper.get('[data-testid="town-ladder"]').text()).toContain('再攒 1,448 工分升为村庄')
    expect(wrapper.get('[data-testid="town-ladder"]').text()).not.toContain('¥')
    expect(wrapper.get('[data-testid="town-provisions"]').text()).toContain('还能撑 118 天')
    // 公积金 in 金库's place: the fund the official spends at its huddles, in 工分.
    const fund = wrapper.get('[data-testid="town-fund"]')
    expect(fund.find('.ag-town-figure').text()).toBe('21 工分')
    expect(fund.text()).toContain('近 30 天用去 27 工分')
    expect(fund.get('[data-testid="town-last-huddle"]').text()).toMatch(/^最近一次碰头会：2026\/12\/0[56] \d{2}:\d{2}，办了 \d+ 件事$/)
    expect(wrapper.text()).toContain('每隔几小时开一次碰头会，处理「!」和升级箭头')
    // The owner dropped 金库 (5 December): the town page shows no yuan at all.
    expect(wrapper.find('[data-testid="town-vault"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('¥')
    expect(wrapper.get('[data-testid="town-stats"]').text()).toContain('民居')
    expect(wrapper.text()).toContain('Inkline Town')
    wrapper.unmount()
  })

  it('mounts the viewer in AG colours, keeps one private picture per visit, and lets the town be exported', async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()
    const options = viewer.mountTown.mock.calls[0][1]
    expect(options.palette).toMatchObject({ ink: expect.any(Number), land: expect.any(Number) })
    expect(options.locale).toBe('zh')
    // Today's weather is drawn over the town from the first frame.
    expect(options.weather).toEqual(thriving.weather.today)
    expect(api.putTownPicture).toHaveBeenCalledTimes(1)
    // The card always gets the whole town, wherever the customer has moved the camera.
    expect(viewer.instance.picture).toHaveBeenCalledWith(1200, 630, 'image/jpeg', 0.8, 'overview')
    expect(wrapper.get('[data-testid="town-export"]').attributes('disabled')).toBeUndefined()
    // The drawn town stands alone: no "drawing your town" placeholder beside it while nothing is picked.
    expect(wrapper.find('.ag-town-stage[data-state="founding"]').exists()).toBe(false)
    wrapper.unmount()
    expect(viewer.instance.destroy).toHaveBeenCalled()
  })

  it("puts AG's camera controls in the stage and follows the zoom, from buttons or gestures", async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()
    const stage = wrapper.get('[data-testid="town-viewer"]')
    expect(stage.find('[data-testid="town-camera"]').exists()).toBe(true)
    expect(wrapper.get('[data-testid="town-zoom"]').text()).toBe('1.0×')
    // The town plays unless the visitor asked for less motion (the test setup may say so); the button stops or starts it.
    const startSpeed = (viewer.mountTown.mock.calls[0][1] as { speed: number }).speed
    expect(wrapper.get('[data-testid="town-motion"]').attributes('aria-label')).toBe(startSpeed === 1 ? '暂停' : '播放')
    await wrapper.get('[data-testid="town-motion"]').trigger('click')
    expect(viewer.instance.setSpeed).toHaveBeenCalledWith(startSpeed === 1 ? 0 : 1)
    expect(wrapper.get('[data-testid="town-motion"]').attributes('aria-label')).toBe(startSpeed === 1 ? '播放' : '暂停')
    await wrapper.get('[data-testid="town-zoom-in"]').trigger('click')
    await wrapper.get('[data-testid="town-turn-left"]').trigger('click')
    await wrapper.get('[data-testid="town-overview"]').trigger('click')
    expect(viewer.instance.zoomIn).toHaveBeenCalledTimes(1)
    expect(viewer.instance.turn).toHaveBeenCalledWith(-1)
    expect(viewer.instance.overview).toHaveBeenCalledTimes(1)
    // A pinch to the limit: the reading follows and the button at that end is disabled.
    const { onCamera } = viewer.mountTown.mock.calls[0][1] as { onCamera: (camera: { zoom: number; minZoom: number; maxZoom: number }) => void }
    onCamera({ zoom: 4, minZoom: 0.35, maxZoom: 4 })
    await flushPromises()
    expect(wrapper.get('[data-testid="town-zoom"]').text()).toBe('4.0×')
    expect(wrapper.get('[data-testid="town-zoom-in"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="town-zoom-out"]').attributes('disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it("marks the customer's own town in the dealings and dates strangers' news by the day", async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    const news = wrapper.get('[data-testid="town-news"]')
    expect(news.find('[data-mine] .ag-town-mine').text()).toBe('你的石原屯')
    const strangers = news.findAll('li:not([data-mine])')
    expect(strangers.length).toBeGreaterThan(0)
    // Dated to Shanghai midnight by the server: the Shanghai day, with no time, wherever the viewer is.
    expect(strangers[0].get('time').attributes('datetime')).toBe('2026-12-06T00:00:00+08:00')
    expect(strangers[0].get('time').text()).toBe('2026/12/06')
    wrapper.unmount()
  })

  it('fills the granary by its store against the cap, and reads 保有 with what recent spending can keep', async () => {
    api.getTown.mockResolvedValue({
      ...thriving,
      condition: 'recovering',
      provisions: { until: '2027-01-02T00:00:00+08:00', daysLeft: 30, famineDays: 0, granary: 6, granaryCap: 24, upkeepPerDay: 0.2, aid: 1.5, vitality: 0.9, sustainableShare: 0.62 },
    })
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    const granary = wrapper.get('[data-testid="town-provisions"]')
    expect(granary.get('[role="meter"]').attributes('aria-valuenow')).toBe('25')
    expect(granary.get('[data-testid="town-store"]').text()).toBe('至 2027/01/02 · 邻里接济过 7.5 天口粮')
    const kept = wrapper.get('[data-testid="town-vitality"]')
    expect(kept.find('.ag-town-figure').text()).toBe('90%')
    expect(kept.get('[role="meter"]').attributes('aria-valuenow')).toBe('90')
    const sustain = kept.get('[data-testid="town-sustain"]')
    expect(sustain.attributes('data-tone')).toBe('warn')
    expect(sustain.find('svg').exists()).toBe(true)
    expect(sustain.text()).toBe('近 30 天的使用只养得起 62% 的小镇')
    wrapper.unmount()
  })

  it('reads the town’s 编制 from the engine: heavy works against 工业, each sector used against its cap', async () => {
    const quota = {
      version: 1,
      kinds: [{ kind: 'mill', sector: 2, used: 2, cap: 2 }, { kind: 'market', sector: 3, used: 3, cap: 4 }],
      sectors: [{ sector: 1, used: 9, cap: 14 }, { sector: 2, used: 7, cap: 9 }, { sector: 3, used: 6, cap: 11 }],
      ratings: { industry: { level: 0, heavy: 0, heavyCap: 0 }, power: { level: 2 }, waterworks: { level: 4, farms: 4 } },
    }
    api.getTown.mockResolvedValue({ ...thriving, growth: { rule: 'ag-town-17', builtHomes: 88, earnedHomes: 88, pendingHomes: 0, waterworks: 4, power: 2, industry: 0, protection: 0.36, quota } })
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    const ledger = wrapper.get('[data-testid="town-build-ledger"]')
    expect(ledger.get('[data-testid="town-quota-industry"]').text()).toBe('工业 0 级 · 重工业 0/0 处（矿井、铁匠铺）')
    expect(ledger.get('[data-testid="town-quota-sectors"]').text()).toBe('编制 · 农林牧渔 9/14 · 工矿制造 7/9 · 供销与公共服务 6/11')
    expect(ledger.text()).toContain('电力 2 级 · 水利 4 级（农田另加 4 块）')
    // An older summary without a quota keeps the old ratings line.
    wrapper.unmount()
    api.getTown.mockResolvedValue({ ...thriving, growth: { rule: 'ag-town-16', builtHomes: 88, earnedHomes: 88, pendingHomes: 0, waterworks: 4, power: 2, industry: 0, protection: 0.36 } })
    const old = render()
    await flushPromises()
    expect(old.find('[data-testid="town-quota-industry"]').exists()).toBe(false)
    expect(old.get('[data-testid="town-build-ledger"]').text()).toContain('水利 4 级 · 电力 2 级 · 工业 0 级')
    old.unmount()
  })

  it('past the city, counts households in the core and the districts, and says what keeping them takes', async () => {
    const metro = { version: 1, households: 1460, core: 320, districts: 1140, list: [
      { kind: 'dormitory', households: 100, storeys: 6, ring: 1, slot: 0 }, { kind: 'works', households: 25, storeys: 3, ring: 1, slot: 1 },
      { kind: 'dormitory', households: 100, storeys: 7, ring: 1, slot: 2 },
    ] }
    api.getTown.mockResolvedValue({ ...thriving, growth: { rule: 'ag-town-18', builtHomes: 320, earnedHomes: 320, pendingHomes: 0, waterworks: 9, power: 7, industry: 5, protection: 0.7, earnedHouseholds: 1500, metro } })
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    const ledger = wrapper.get('[data-testid="town-build-ledger"]')
    expect(ledger.get('[data-testid="town-households"]').text()).toBe('共 1460 户 · 城区 320 户 · 片区 1140 户')
    expect(ledger.text()).toContain('片区 3 处，最高 7 层')
    expect(ledger.text()).toContain('规划 1500 户')
    expect(ledger.text()).toContain('级别越高，维持所需越多')
    expect(ledger.find('[data-testid="town-core-building"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('while the core is still being built, counts only the homes standing and says how many are to come', async () => {
    // A hamlet whose use now earns a 大城市: 12 homes stand of the 245 earned; the districts are drawn.
    const metro = { version: 1, households: 29, core: 12, districts: 17, kept: 262, earnedCore: 245, list: [{ kind: 'blocks', households: 17, storeys: 4, ring: 1, slot: 0 }] }
    api.getTown.mockResolvedValue({ ...thriving, catchingUp: true, growth: { rule: 'ag-town-18', builtHomes: 12, earnedHomes: 245, pendingHomes: 233, waterworks: 1, power: 0, industry: 0, protection: 0.1, earnedHouseholds: 262, metro } })
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    const ledger = wrapper.get('[data-testid="town-build-ledger"]')
    expect(ledger.get('[data-testid="town-households"]').text()).toBe('共 29 户 · 城区 12 户 · 片区 17 户')
    expect(ledger.get('[data-testid="town-core-building"]').text()).toBe('城区住宅在建：已建 12 户，应建 245 户')
    expect(ledger.text()).toContain('规划 262 户')
    wrapper.unmount()
  })

  it('before the first day of use, shows how the granary fills and no 保有 yet', async () => {
    api.getTown.mockResolvedValue({ ...thriving, provisions: { daysLeft: 0, famineDays: 0, granary: 0, granaryCap: 0, upkeepPerDay: 0, aid: 0, vitality: 1, sustainableShare: 0 } })
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[data-testid="town-provisions"]').text()).toContain('用过 AG 之后，粮仓才会开始存粮')
    expect(wrapper.find('[data-testid="town-provisions"] [role="meter"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="town-vitality"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it("reads the engine's own towns: one never used, one rebuilding after a fall", async () => {
    api.getTown.mockResolvedValue(neverUsed)
    api.getRegion.mockResolvedValue(regionThriving)
    const fresh = render()
    await flushPromises()
    expect(fresh.get('[data-testid="town-provisions"]').text()).toContain('用过 AG 之后，粮仓才会开始存粮')
    expect(fresh.find('[data-testid="town-vitality"]').exists()).toBe(false)
    fresh.unmount()
    api.getTown.mockResolvedValue(recovering)
    const back = render()
    await flushPromises()
    expect(back.get('[data-testid="town-state"]').text()).toBe('重建中')
    const kept = back.get('[data-testid="town-vitality"]')
    expect(kept.find('.ag-town-figure').text()).toBe('79%')
    expect(kept.find('.ag-meter').attributes('data-tone')).toBe('neutral')
    expect(kept.get('[data-testid="town-sustain"]').text()).toBe('近 30 天的使用养得起整个小镇')
    expect(back.get('[data-testid="town-provisions"]').text()).toContain('还能撑 171 天')
    expect(back.get('[data-testid="town-last-huddle"]').text()).toMatch(/^最近一次碰头会：2026\/12\/0[56] \d{2}:\d{2}，办了 1 件事$/)
    expect(back.get('[data-testid="town-journal"]').text()).toContain('碰头会：')
    back.unmount()
  })

  it("chalks the weather, names the official's temperament and lists the neighbours", async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    const weather = wrapper.get('[data-testid="town-weather"]')
    expect(weather.text()).toBe('今日 雪 · 明日 晴')
    expect(weather.find('.ag-town-spell').exists()).toBe(false)
    expect(wrapper.text()).toContain('这里的事务由组长（急性子）打理')
    expect(wrapper.findAll('[data-testid="town-neighbours"] [data-level]').map((n) => n.text())).toEqual(['银山屯 疏远', '碧川屯 疏远', '桑湖屯 相识'])
    wrapper.unmount()
    // A typhoon or a spell is a warning chip with its icon and word.
    api.getTown.mockResolvedValue({ ...thriving, weather: { today: { day: 1, month: 8, sky: 'gale', spell: null, typhoon: true }, tomorrow: { day: 2, month: 8, sky: 'downpour', spell: 'flood', typhoon: false } } })
    const storm = render()
    await flushPromises()
    const chips = storm.findAll('[data-testid="town-weather"] .ag-town-spell')
    expect(chips.map((chip) => chip.text())).toEqual(['台风', '内涝'])
    expect(chips.every((chip) => chip.find('svg').exists() && chip.attributes('data-tone') === 'warn')).toBe(true)
    expect(storm.get('[data-testid="town-weather"]').text()).toContain('今日 大风 · 明日 暴雨')
    storm.unmount()
  })

  it("hands a new day's weather to the stage on refresh, without drawing the town again", async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    const wrapper = render()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 5))
    await flushPromises()
    const rainy = { ...thriving.weather.today, day: thriving.weather.today.day + 1, sky: 'rain' }
    api.getTown.mockResolvedValue({ ...thriving, weather: { today: rainy, tomorrow: thriving.weather.tomorrow } })
    await wrapper.get('[data-testid="town-refresh"]').trigger('click')
    await flushPromises()
    expect(viewer.instance.setWeather).toHaveBeenCalledWith(rainy)
    expect(viewer.mountTown).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('shows famine as an alert with the days without food', async () => {
    api.getTown.mockResolvedValue(famine)
    api.getRegion.mockResolvedValue(regionFamine)
    const wrapper = render()
    await flushPromises()
    expect(wrapper.get('[data-testid="town-state"]').attributes('data-tone')).toBe('crit')
    expect(wrapper.get('[data-testid="town-state"]').text()).toBe('断粮')
    expect(wrapper.get('[data-testid="town-provisions"]').attributes('data-tone')).toBe('crit')
    expect(wrapper.get('[data-testid="town-provisions"]').text()).toContain('已断粮 30 天')
    wrapper.unmount()
  })

  it('waits while the town is founded, and says so when the town is off', async () => {
    api.getTown.mockResolvedValue(founding)
    api.getRegion.mockResolvedValue({ enabled: true, size: 48, towns: [], links: [], news: [] })
    const wrapper = render()
    await flushPromises()
    expect(viewer.mountTown).not.toHaveBeenCalled()
    expect(wrapper.get('[data-testid="town-stage"]').text()).toContain('正在为你建镇')
    wrapper.unmount()
    api.getTown.mockResolvedValue(disabled)
    const off = render()
    await flushPromises()
    expect(off.find('[data-testid="town-disabled"]').exists()).toBe(true)
    expect(off.find('[data-testid="town-head"]').exists()).toBe(false)
    off.unmount()
  })

  it('reads what the visitor taps in the town, and the whole town’s ledger and dealings beside it (read only)', async () => {
    api.getTown.mockResolvedValue(thriving)
    api.getRegion.mockResolvedValue(regionThriving)
    viewer.instance.ledger.mockReturnValue({
      homes: 5, people: { settlers: 20, citizens: 0, burghers: 0, total: 20 }, labour: { jobs: 6, employed: 6 }, needs: [{ need: 'food', met: 5, of: 5 }],
      larder: { stored: 12, eaten: 5, rotted: 0 }, stores: [{ good: 'planks', amount: 9 }], spirit: 12, sectors: { 1: 3, 2: 1, 3: 1 },
      works: { working: 5 }, sites: 0, sick: 0, burning: 0, fields: 4, parks: 0, ruins: 0,
    })
    viewer.instance.policy.mockReturnValue({ id: 'grain', zh: '以粮为纲', en: 'Grain first', works: [] })
    const wrapper = render()
    await flushPromises()
    await new Promise((resolve) => setTimeout(resolve, 0))
    await flushPromises()
    expect(wrapper.get('[data-testid="town-ledger"]').text()).toContain('20 人 · 5 户')
    expect(wrapper.get('[data-testid="town-policy"]').text()).toContain('以粮为纲')
    expect(wrapper.get('[data-testid="town-dealings"]').text()).toContain('碧川屯')
    const options = viewer.mountTown.mock.calls[0][1] as { onInspect?: (reading: unknown) => void }
    expect(typeof options.onInspect).toBe('function')
    options.onInspect?.({ type: 'ruin', id: 4, cause: 'collapsed' })
    await flushPromises()
    expect(wrapper.get('[data-testid="town-inspector"]').text()).toContain('年久倒塌')
    await wrapper.get('[data-testid="town-inspector-close"]').trigger('click')
    expect(viewer.instance.select).toHaveBeenCalledWith(null)
    expect(wrapper.find('[data-testid="town-inspector"]').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('¥')
    wrapper.unmount()
  })
})
