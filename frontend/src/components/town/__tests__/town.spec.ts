import { afterEach, describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import zh from '@/i18n/locales/zh'
import type { Region, RegionNews, Town } from '@/api/town'
import thriving from './fixtures/town-thriving.json'
import regionThriving from './fixtures/region-as-thriving.json'
import huddles from './fixtures/journal-tended.json'
import weatherJournal from './fixtures/journal-weather.json'
import community1 from './fixtures/journal-community-1.json'
import community4 from './fixtures/journal-community-4.json'
import {
  boxesOverlap, conditionIcon, conditionTone, journalLine, labelBox, neighbourIds, newsParts, placeLabels, spreadTowns, provisionsTone, sealChars, sizeOf, stemOf,
  pointsAmount, pointsText, pointsToNext, sustainTone, townLook, townPalette, viewerUrl, vitalityTone, wordsIn, spiritWord, dealingWhy,
} from '../town'

const i18n = createI18n({ legacy: false, locale: 'zh', messages: { zh } })
const t = i18n.global.t as unknown as (key: string, values?: Record<string, unknown>) => string

afterEach(() => {
  document.documentElement.classList.remove('dark')
  document.documentElement.removeAttribute('style')
})

describe('town identity', () => {
  it('keeps a seal to the name stem, two characters at most, the same at every tier', () => {
    expect(stemOf('青溪屯')).toBe('青溪')
    expect(stemOf('青溪市')).toBe('青溪')
    expect(sealChars('石原屯')).toEqual(['石', '原'])
    expect(sealChars('你')).toEqual(['你'])
  })

  it('sizes towns from the server bucket, else from homes (15 and 50) or the tier', () => {
    expect(sizeOf({ size: 3, tier: 0 })).toBe(3)
    expect(sizeOf({ homes: 15, tier: 3 })).toBe(1)
    expect(sizeOf({ homes: 16, tier: 0 })).toBe(2)
    expect(sizeOf({ homes: 51, tier: 0 })).toBe(3)
    expect(sizeOf({ tier: 1 })).toBe(2)
  })

  it('gives conditions their signals: hungry warns, famine and ruin alert, abandoned fades, the rest stay ink', () => {
    expect(['thriving', 'recovering', 'founding', 'hungry', 'famine', 'ruined', 'abandoned'].map(conditionTone))
      .toEqual(['neutral', 'neutral', 'neutral', 'warn', 'crit', 'crit', 'unknown'])
    expect(conditionIcon('hungry')).toBe('exclamationTriangle')
    expect(conditionIcon('famine')).toBe('xCircle')
    expect(conditionIcon('thriving')).toBeNull()
  })

  it('reads the granary as fed, about to run out, empty, or not yet filled', () => {
    expect(provisionsTone({ provisions: { daysLeft: 119, famineDays: 0 } })).toBe('good')
    expect(provisionsTone({ provisions: { daysLeft: 6, famineDays: 0 } })).toBe('warn')
    expect(provisionsTone({ provisions: { daysLeft: 0, famineDays: 7 } })).toBe('crit')
    expect(provisionsTone({ provisions: { daysLeft: 0, famineDays: 0 } })).toBe('unknown')
  })

  it('counts the points to the next tier, and nothing at the top', () => {
    expect(pointsToNext(52.71, 1500)).toBe(1448)
    expect(pointsToNext(200000, undefined)).toBe(0)
    expect(pointsText(2006.4)).toBe('2,006')
  })
})

describe('town words', () => {
  it('words every journal kind in the fixture, naming neighbours by town name only', () => {
    const town = thriving as unknown as Town
    const lines = town.journal.map((event) => journalLine(event, t))
    expect(lines.every((line) => typeof line === 'string' && line.length > 0)).toBe(true)
    expect(lines[0]).toBe('向桑湖屯伸出援手，送去木板 8。')
    expect(JSON.stringify(town.journal)).not.toMatch(/user_?id|email|username/i)
    expect(wordsIn(town.tier!.official, 'zh')).toBe('组长')
  })

  it("marks the customer's own town in region news by the server's flags", () => {
    const parts = newsParts({ at: '', kind: 'aidSent', from: '石原屯', to: '银山屯', amount: 0.0022, days: 0.25, fromMine: true, toMine: false }, t)
    // Aid reads as days of the receiving town's food; its points are tiny.
    expect(parts.map((part) => part.text).join('')).toBe('你的石原屯向银山屯送去 0.25 天口粮')
    expect(parts.filter((part) => part.mine).map((part) => part.text)).toEqual(['你的石原屯'])
    const trade = newsParts({ at: '', kind: 'tradeSent', from: '碧川屯', to: '银山屯', good: 'bread', amount: 4, fromMine: false, toMine: false }, t)
    expect(trade.map((part) => part.text).join('')).toBe('碧川屯向银山屯运去馒头 4')
    expect(trade.some((part) => part.mine)).toBe(false)
  })

  it('falls back to the own town name only for a server without the flags', () => {
    const news = { at: '', kind: 'aidSent', from: '碧川屯', to: '石原屯', amount: 1 } as RegionNews
    expect(newsParts(news, t, '石原屯').find((part) => part.mine)?.text).toBe('你的石原屯')
  })

  it('finds the neighbours from the links', () => {
    const region = regionThriving as unknown as Region
    const mine = region.towns.find((town) => town.mine)!
    const ids = neighbourIds(region, mine.id)
    expect(ids.has(mine.id)).toBe(false)
    expect([...ids].every((id) => region.towns.some((town) => town.id === id))).toBe(true)
  })
})

describe('town palette', () => {
  it("draws the town in AG's paper and ink on a light page, and at the viewer's dusk on a dark one", () => {
    document.documentElement.style.setProperty('--ag-ink', '#000000')
    document.documentElement.style.setProperty('--ag-paper', '#ffffff')
    document.documentElement.style.setProperty('--ag-paper-2', '#f5f5f5')
    expect(townPalette()).toMatchObject({ ink: 0x000000, land: 0xffffff, plate: 0xf5f5f5 })
    expect(townLook()).toMatchObject({ theme: 'light', palette: { land: 0xffffff } })
    // On black paper our walls were the colour of the ground (owner: "too hard to see"): no palette of ours at dusk.
    document.documentElement.classList.add('dark')
    expect(townLook()).toEqual({ theme: 'dark' })
  })
})

describe('upkeep', () => {
  it('words shrinking and regrowing, and aid in yuan of grain', () => {
    const line = (kind: string, data: Record<string, unknown>) => journalLine({ at: '', kind, data: { kind, ...data } }, t)
    expect(line('shrank', { homes: 3, buildings: 0, total: 41, vitality: 0.83 })).toBe('缺粮，外围 3 处民居荒废，余 41 处，保有 83%。')
    expect(line('shrank', { homes: 3, buildings: 2, total: 41, vitality: 0.83 })).toBe('缺粮，外围 3 处民居和 2 座建筑荒废，余民居 41 处，保有 83%。')
    expect(line('regrew', { homes: 2, total: 43, vitality: 0.88 })).toBe('重建民居 2 处，共 43 处，保有 88%。')
    expect(line('aidSent', { to: '银山屯', points: 0.0022, days: 0.25 })).toBe('向银山屯送去 0.25 天口粮。')
    expect(line('aidReceived', { from: '碧川屯', points: 0.0022, days: 0.25 })).toBe('碧川屯送来 0.25 天口粮。')
  })

  it('words the facilities closed for standing over the town’s 编制, kind by kind', () => {
    const line = (data: Record<string, unknown>) => journalLine({ at: '', kind: 'overQuota', data: { kind: 'overQuota', ...data } }, t)
    expect(line({ closed: { mill: 4, bakery: 5 }, total: 9 })).toBe(`裁撤超编设施 9 处：${t('town.kinds.mill')} 4 处、${t('town.kinds.bakery')} 5 处。`)
    expect(line({ closed: { mill: 0 }, total: 0 })).toBe('裁撤超编设施 0 处：。')
  })

  it('reads 保有 from the condition, and warns when recent spending cannot keep the whole town', () => {
    expect(vitalityTone({ condition: 'thriving' })).toBe('good')
    expect(vitalityTone({ condition: 'recovering' })).toBe('neutral')
    expect(vitalityTone({ condition: 'hungry' })).toBe('warn')
    expect(vitalityTone({ condition: 'famine' })).toBe('crit')
    expect(sustainTone(1.2)).toBe('neutral')
    expect(sustainTone(0.6)).toBe('warn')
    expect(sustainTone(undefined)).toBeNull()
  })
})

describe('huddles (碰头会)', () => {
  const line = (data: Record<string, unknown>) => journalLine({ at: '', kind: 'tended', data: { kind: 'tended', ...data } }, t)

  it("words the engine's own huddles: grouped by action, building and good, with the places left waiting", () => {
    const [first, , third] = huddles as Array<{ at: string; kind: string; data: Record<string, unknown> }>
    expect(journalLine(first!, t)).toBe('碰头会：卖出羊圈的羊毛、卖出 4 处农场的小麦、给纺织社买进羊毛、卖出碾坊的面粉，用去 0.28 工分；2 处还在等。')
    expect(journalLine(third!, t)).toBe('碰头会：给 4 处碾坊买进小麦、给农具厂买进矿石、给纺织社买进羊毛，用去 0.6 工分；6 处还在等。')
  })

  it('names four things, then counts the rest, and adds parks, paving and homes that rose', () => {
    const items = ['reopen', 'merge', 'close', 'upgrade', 'sell'].map((action, i) => ({ building: ['bakery', 'farm', 'mine', 'mill', 'farm'][i], action, good: action === 'sell' ? 'wheat' : undefined, problem: 'stopped', fixed: true }))
    expect(line({ items, points: 12.34, parks: 2, paving: 3, risen: 1 }))
      .toBe('碰头会：重开馒头坊、撤并农场、关停矿场、升级碾坊等 5 项、修了 2 块公园、铺了 3 块路面、1 处民居升了一等，用去 12 工分。')
    expect(line({ items: [{ building: 'farm', problem: 'growing', action: 'wait', fixed: false }], points: 0 })).toBe('碰头会：1 处还在等，暂时无事可办。')
    // An action the page has no words for yet counts as done, never as waiting.
    expect(line({ items: [{ building: 'quarry', problem: 'depleted', action: 'relocate', fixed: true }], points: 3 })).toBe('碰头会：处理采石场，用去 3 工分。')
  })

  it('reads points as hundredths for a hamlet and whole numbers for a town', () => {
    expect(pointsAmount(0.0022)).toBe('0.0022')
    expect(pointsAmount(0.28)).toBe('0.28')
    expect(pointsAmount(7.5357)).toBe('7.5')
    expect(pointsAmount(48.2236)).toBe('48')
  })
})

describe('weather, the official and neighbours', () => {
  type Event = { at: string; kind: string; data: Record<string, unknown> }
  const lines = (journal: unknown) => (journal as Event[]).map((event) => journalLine(event, t))

  it("names each disaster plainly, never as 自然灾害, and never ties it to food", () => {
    const [slipped, repaired, storm, , , fire, , , frost] = lines(weatherJournal)
    expect(storm).toBe('风灾：3 处受损。')
    expect(fire).toBe('火情：2 处房屋倒塌。')
    expect(frost).toBe('霜冻：19 块地要补种；早有准备，损失较小。')
    expect(repaired).toContain('修好民居')
    expect(slipped).toContain('；漏看了 1 处')
    expect(slipped).toContain('（1 处出了差错）')
    const all = lines(weatherJournal).join('')
    for (const word of ['自然灾害', '饥荒', '断粮', '口粮']) expect(all).not.toContain(word)
  })

  it("words trade, help, relations and a new official from two neighbours' journals", () => {
    const one = lines(community1)
    expect(one).toContain('与桑湖屯互换：用羊毛 10 换来农具 10。')
    expect(one).toContain('向桑湖屯伸出援手，送去木板 8。')
    expect(one).toContain('因互通有无，与桑湖屯的关系变为相识。')
    expect(one).toContain('新任组长上任，是个急性子。')
    const four = lines(community4)
    expect(four).toContain('碧川屯伸出援手，送来木板 12。')
    expect(four).toContain('与石原屯互换：用农具 10 换来羊毛 10。')
  })

  it('words help and barter in the region news', () => {
    const news = (regionThriving as unknown as Region).news
    const say = (kind: string) => newsParts(news.find((item) => item.kind === kind)!, t).map((part) => part.text).join('')
    expect(say('reliefSent')).toMatch(/伸出援手，送去木板 \d+$/)
    expect(say('barter')).toMatch(/互换：.+ \d+ 换.+ \d+$/)
  })
})

describe('region names', () => {
  const seal = (id: string, cx: number, cy: number, size = 1.9) => ({ id, cx, cy, seal: size })
  const ask = (id: string, cx: number, cy: number, mine = false, text = '青溪屯', size = 1.9) => ({ id, cx, cy, seal: size, mine, text })

  it('names a town below its seal when there is room', () => {
    const [label] = placeLabels([ask('a', 24, 24, true, '你的青溪屯', 3.4)], [seal('a', 24, 24, 3.4)], 48, 480)
    expect(label).toMatchObject({ id: 'a', place: 'below' })
    expect(label!.left).toBeCloseTo(50)
  })

  it('lifts a name off the bottom edge rather than cross the frame', () => {
    const [label] = placeLabels([ask('a', 22.5, 46.5)], [seal('a', 22.5, 46.5)], 48, 320)
    expect(label!.place).toBe('above')
  })

  it("never covers another town's seal: the name moves to a free side", () => {
    // A neighbour sits right under the customer's town, where its name would go.
    const labels = placeLabels([ask('mine', 18.5, 42.5, true, '你的石原屯', 3.4)], [seal('mine', 18.5, 42.5, 3.4), seal('n', 19.5, 46)], 48, 320)
    expect(labels[0]!.place).not.toBe('below')
  })

  it("always shows the customer's own name, and leaves out a neighbour's that has no room", () => {
    const crowd = [seal('mine', 24, 24, 3.4), seal('n', 24.6, 24.8), ...Array.from({ length: 16 }, (_, i) => seal(`x${i}`, 18 + (i % 4) * 4, 18 + Math.floor(i / 4) * 4))]
    const labels = placeLabels([ask('mine', 24, 24, true, '你的青溪屯', 3.4), ask('n', 24.6, 24.8, false, '碧川屯')], crowd, 48, 300)
    expect(labels.map((label) => label.id)).toContain('mine')
    expect(labels.map((label) => label.id)).not.toContain('n')
  })

  it("slides a name along the board's edge rather than leave a town on the rim unnamed", () => {
    // A town on the left rim with a neighbour to its right: below and above cross the frame, right covers the neighbour.
    const [label] = placeLabels([ask('a', 0.8, 20)], [seal('a', 0.8, 20), seal('b', 3.4, 20)], 48, 480)
    expect(label).toMatchObject({ id: 'a', place: 'below' })
    const box = labelBox(label!, 480)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x).toBeLessThan(0.8 * 10)
  })

  it("keeps every name off a town's signal, its own town's included", () => {
    // The signal stands off the seal's top-right corner; with the space below taken, the name goes to the left.
    const spots = [seal('a', 24, 24), seal('a:signal', 24 + 0.95 + 0.3, 24 - 0.95 - 0.45, 1.5), seal('b', 24, 26.6)]
    const [label] = placeLabels([ask('a', 24, 24)], spots, 48, 480)
    expect(label!.place).toBe('left')
    const box = labelBox(label!, 480)
    const mark = { x: (24 + 1.25 - 0.75) * 10, y: (24 - 1.4 - 0.75) * 10, w: 15, h: 15 }
    expect(boxesOverlap(box, mark)).toBe(false)
  })

  it("puts the customer's own name where it covers least when no side is clear", () => {
    // Boxed in at the bottom-left corner: below and left leave the board; above slides onto it and grazes one seal's
    // corner, right lies across a whole seal. The name takes above.
    const spots = [seal('mine', 1.7, 46.3, 3.4), seal('up', 4.6, 41.4), seal('east', 6.6, 46.3)]
    const [label] = placeLabels([ask('mine', 1.7, 46.3, true, '你的石原屯', 3.4)], spots, 48, 480)
    expect(label).toMatchObject({ id: 'mine', place: 'above' })
  })

  it('loads the viewer from its own folder, never from /town/, which is the page', () => {
    expect(viewerUrl()).toMatch(/\/town-viewer\/viewer\.js$/)
  })
})

describe('spreadTowns', () => {
  const spot = (id: string, cx: number, cy: number, seal = 2) => ({ id, cx, cy, seal })
  const clearance = (a: { cx: number; cy: number; seal: number }, b: { cx: number; cy: number; seal: number }) => Math.hypot(a.cx - b.cx, a.cy - b.cy) - (a.seal + b.seal) / 2

  it('parts crowded seals until each pair stands the gap clear, inside the field', () => {
    const crowd = [spot('mine', 31, 27, 3.4), spot('a', 28, 31), spot('b', 30, 33), spot('c', 34, 30), spot('d', 31, 27)]
    const spread = spreadTowns(crowd, 48, 2.8)
    for (let i = 0; i < spread.length; i++) {
      expect(spread[i].cx - spread[i].seal / 2).toBeGreaterThanOrEqual(0)
      expect(spread[i].cy + spread[i].seal / 2).toBeLessThanOrEqual(48)
      for (let j = i + 1; j < spread.length; j++) expect(clearance(spread[i], spread[j])).toBeGreaterThan(2.7)
    }
  })

  it('leaves a county that already has room where the engine put it, and draws the same map every time', () => {
    const open = [spot('a', 5, 5), spot('b', 40, 8), spot('c', 20, 40)]
    expect(spreadTowns(open, 48, 2.8)).toEqual(open)
    const crowd = [spot('a', 24, 24), spot('b', 24, 24), spot('c', 25, 24)]
    expect(spreadTowns(crowd, 48, 2.8)).toEqual(spreadTowns(crowd, 48, 2.8))
  })
})

describe('neighbourly dealings (邻里互助)', () => {
  const line = (kind: string, data: Record<string, unknown>) => journalLine({ at: '', kind, data: { kind, ...data } }, t)
  it('words the customer’s own dealings apart from the official’s, and every step of a trade offer', () => {
    expect(line('aidSent', { to: '银山屯', days: 0.5, chosen: true })).toBe('你批准向银山屯送去 0.5 天口粮。')
    expect(line('tradeSent', { to: '银山屯', good: 'planks', amount: 10, chosen: true })).toBe('你批准向银山屯赠送木板 10。')
    expect(line('tradeSent', { to: '银山屯', good: 'planks', amount: 10 })).toBe('向银山屯运去木板 10。')
    expect(line('barter', { with: '碧川屯', chosen: true, gave: { good: 'fish', amount: 10 }, got: { good: 'wool', amount: 8 } })).toBe('与碧川屯谈成互换：用鲜鱼 10 换来羊毛 8。')
    expect(line('barter', { with: '碧川屯', pending: true, gave: { good: 'fish', amount: 10 }, got: { good: 'wool', amount: 8 } })).toContain('正在调运')
    expect(line('tradeReceived', { from: '碧川屯', good: 'fish', amount: 10, pending: true })).toContain('入库后计入台账')
    expect(line('offerMade', { with: '碧川屯', give: { good: 'fish', amount: 10 }, want: { good: 'wool', amount: 8 } })).toBe('你向碧川屯提议：拿鲜鱼 10 换羊毛 8。')
    expect(line('offerReceived', { with: '碧川屯', give: { good: 'fish', amount: 10 }, want: { good: 'wool', amount: 8 } })).toBe('碧川屯提议：拿鲜鱼 10 换你的羊毛 8。')
    expect(line('offerDeclined', { with: '碧川屯' })).toBe('碧川屯婉拒了你的互换提议。')
    expect(line('offerWithdrawn', { with: '碧川屯' })).toBe('碧川屯撤回了互换提议。')
  })

  it('words a refused dealing, with when it opens again', () => {
    expect(dealingWhy({ reason: 'notNeeded' }, t, (at) => at)).toBe('他们不缺粮。')
    expect(dealingWhy({ reason: 'waiting', metadata: { next: 'T' } }, t, (at) => `[${at}]`)).toBe('[T]后可以再来。')
    expect(dealingWhy({ reason: 'mystery' }, t, (at) => at)).toBe('没办成，请稍后再试。')
    expect(dealingWhy(undefined, t, (at) => at)).toBe('没办成，请稍后再试。')
  })

  it('puts the town’s spirit in a word', () => {
    expect(spiritWord(80)).toBe('high')
    expect(spiritWord(40)).toBe('steady')
    expect(spiritWord(0)).toBe('low')
    expect(spiritWord(-60)).toBe('slack')
  })
describe('the campaign in the journal', () => {
  it('words the campaign’s events plainly, casualties included, and a relation spoiled by it', () => {
    const line = (event: Record<string, unknown>) => journalLine({ at: '', kind: 'campaign', data: { kind: 'campaign', event } }, t)
    expect(line({ id: 'a', kind: 'parade', day: 20430, theme: 'struggle', stopped: 3 })).toBe('街上游行，3 处停工一日。')
    expect(line({ id: 'b', kind: 'struggle', day: 20430, theme: 'ranks', response: 'protect', by: 'player', roles: ['technician', 'cadre'], outcomes: [], deaths: 0, detained: 1, injured: 0, seizedBy: 'hasty' }))
      .toBe(`批斗会，点名技术员、老干部。你选择「保护技术骨干」：1 人被关押。老干部倒台，造反派夺权，按${t('town.temper.hasty.phrase')}的作风行事。`)
    expect(line({ id: 'c', kind: 'custody', day: 20430, theme: null, deaths: 2 })).toBe('牛棚里 2 人死亡。')
    expect(line({ id: 'd', kind: 'released', day: 20430, theme: null, arrived: 3, by: 'player', cost: 36 })).toBe('平反：3 人走出牛棚，花去公积金 36 分。')
    expect(line({ id: 'e', kind: 'sentDown', day: 20430, theme: 'sentDown', left: 4 })).toBe('4 名知识青年上山下乡，离开了小镇。')
    expect(line({ id: 'f', kind: 'seizure', day: 20430, theme: 'struggle', response: 'team', by: 'official', averted: true })).toBe('夺权未成。官员选择「请求工宣队」。')
    expect(journalLine({ at: '', kind: 'campaign', data: { kind: 'campaign' } }, t)).toBeNull()
    expect(journalLine({ at: '', kind: 'relationChanged', data: { kind: 'relationChanged', with: '银山屯', level: 'strained', reason: 'ideology' } }, t)).toContain('派性')
  })
})
})
