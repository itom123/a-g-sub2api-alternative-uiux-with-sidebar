import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { SheetRowKey } from './sheet'

const zh = {
  input: '输入', output: '输出', cache: '缓存', cacheRead: '缓存读取', unit: '元 / 百万 Token', unitUsd: '美元 / 百万 Token',
  model: '模型', models: '{n} 个模型', group: '分组', groups: '分组', state: '状态', source: '来源',
  unpublished: '报价未公开', otherUnit: '按张或按次计费',
  served: '由 {model} 应答并计费', copy: '复制模型名', copyShort: '复制', copied: '已复制', createKey: '创建密钥',
  context: '上下文', peak: '高峰时段', peakLine: '{days} {hours}，价格 ×{rate}', peakShort: '高峰 ×{rate}', peakNow: '现在是高峰，按 ×{rate} 计费', weekdays: '工作日', daily: '每天', now: '现在', standard: '标准时段',
  keep5m: '5 分钟', keep30m: '30 分钟', keep1h: '1 小时', keep12h: '12 小时',
  available: '可用', issues: '异常', none: '无请求', stale: '已过期', all: '全部', range: '时间范围',
  ranges: { '90m': '90 分钟', '24h': '24 小时', '7d': '7 天', '30d': '30 天' },
  noStatus: '这段时间没有请求', statusFailed: '模型状态加载失败',
  statusStale: '状态更新失败或数据已过期，请勿据此判断当前可用性。', loadingStatus: '正在读取模型状态…',
  outerFirst: '最外圈是 1',
  calledName: '调用名', answers: '应答并计费的模型', prices: '本组价格',
  metered: '按量', subscription: '订阅', exclusive: '专属',
  catalog: '目录', maintain: '维护报价',
  search: '搜索模型', noMatch: '没有符合条件的模型', clear: '清除筛选', refresh: '刷新',
  allGroups: '全部分组', channel: '渠道',
  flat: '长短同价', paid: '实付', official: '官方', officialHint: '切换实付价与官方参考价', officialPrice: '官方 {price}', write: '写入', imageInput: '图片输入', imageOutput: '图片输出',
  wholeRequest: '整个请求按所在档计价', marginal: '仅超出部分按该档计价', effort: '推理 {level}', effortLimit: '推理强度上限 {level}', rpm: '每分钟 {n} 次', quota: '额度', day: '日', week: '周', month: '月',
  groupPrice: '分组价', channelPrice: '渠道价', catalogPrice: '目录价', unset: '未设置', same: '与官方一致', noOfficial: '无官方价', follow: '{n} 个分组按此计费', notSold: '不提供', editGroup: '编辑分组',
  onSale: '在售', everyProvider: '全部供应商', soldIn: '{n} 个分组在售', soldNowhere: '没有分组提供', trace: '查看接线', priority: '优先', imageCache: '图片缓存读取', catalogOf: '目录更新于 {day}', pricesFailed: '价格加载失败', noneOnSale: '还没有在售的模型', lastTime: '最近一次请求时可用', rate: '倍率', reference: '对比官方', answeredBy: '由 {name} 应答', visibility: '供应商报价展示', inStandard: '在标准目录中查看', loadingPrices: '正在读取价格…', showingPrevious: '刷新失败，显示的是上次读取的价格。', handSet: '手工价', deviating: '有偏差', standardList: '标准目录', loadMore: '加载更多', chain: '分组价优先，其次渠道价，最后目录价', searchCatalog: '搜索标准目录', factorFast: 'Fast', factorFlex: 'Flex', factorUltra: 'Ultrafast', wiredTo: '{model}：{source}',
  groupPeak: '高峰 {hours} 再乘 {rate}×', provider: '供应商', dial: '价格罗盘', perImage: '张', perSecond: '秒', perRequest: '次', rim: '有售的分组', million: '百万 Token', allPrices: '完整价目', only: '只看 {name}', allModels: '全部模型',
}
type Messages = { [K in keyof typeof zh]: (typeof zh)[K] extends string ? string : Record<keyof (typeof zh)[K], string> }
const en: Messages = {
  input: 'Input', output: 'Output', cache: 'Cache', cacheRead: 'Cache read', unit: 'CNY / 1M tokens', unitUsd: 'USD / 1M tokens',
  model: 'Model', models: '{n} models', group: 'Group', groups: 'Groups', state: 'Status', source: 'Source',
  unpublished: 'Price not published', otherUnit: 'Billed per image or call',
  served: 'Answered and billed as {model}', copy: 'Copy model name', copyShort: 'Copy', copied: 'Copied', createKey: 'Create a key',
  context: 'Context', peak: 'Peak hours', peakLine: '{days} {hours}, price ×{rate}', peakShort: 'Peak ×{rate}', peakNow: 'Peak hours now: ×{rate}', weekdays: 'Weekdays', daily: 'Every day', now: 'Now', standard: 'Standard hours',
  keep5m: '5 min', keep30m: '30 min', keep1h: '1 h', keep12h: '12 h',
  available: 'Up', issues: 'Issues', none: 'No requests', stale: 'Out of date', all: 'All', range: 'Time range',
  ranges: { '90m': '90 min', '24h': '24 h', '7d': '7 days', '30d': '30 days' },
  noStatus: 'No requests in this time', statusFailed: 'Could not load the model status',
  statusStale: 'The refresh failed or the data is out of date. Current availability cannot be confirmed.', loadingStatus: 'Loading model status…',
  outerFirst: '1 is the outer ring',
  calledName: 'Name you call', answers: 'Model that answers and is billed', prices: 'Group prices',
  metered: 'Metered', subscription: 'Subscription', exclusive: 'Exclusive',
  catalog: 'Catalog', maintain: 'Maintain prices',
  search: 'Search models', noMatch: 'No matching models', clear: 'Clear filters', refresh: 'Refresh',
  allGroups: 'All groups', channel: 'Channel',
  flat: 'Any length', paid: 'Paid', official: 'List', officialHint: 'Switch between paid and list prices', officialPrice: 'List {price}', write: 'Write', imageInput: 'Image in', imageOutput: 'Image out',
  wholeRequest: 'The whole request is billed at its tier', marginal: 'Only what lies over the limit is billed at this tier', effort: 'Reasoning {level}', effortLimit: 'Reasoning up to {level}', rpm: '{n} requests a minute', quota: 'Quota', day: 'day', week: 'week', month: 'month',
  groupPrice: 'Group price', channelPrice: 'Channel price', catalogPrice: 'Catalog price', unset: 'Not set', same: 'Same as list', noOfficial: 'No list price', follow: 'Used by {n} groups', notSold: 'Not offered', editGroup: 'Edit group',
  onSale: 'On sale', everyProvider: 'All providers', soldIn: 'On sale in {n} groups', soldNowhere: 'No group offers it', trace: 'Show the wiring', priority: 'Priority', imageCache: 'Image cache read', catalogOf: 'Catalog of {day}', pricesFailed: 'Could not load the prices', noneOnSale: 'No model is on sale yet', lastTime: 'Up at the last request', rate: 'Rate', reference: 'Against list', answeredBy: 'Answered by {name}', visibility: 'Provider price visibility', inStandard: 'Show in the catalog', loadingPrices: 'Loading prices…', showingPrevious: 'The refresh failed. The last prices are shown.', handSet: 'Set by hand', deviating: 'Differs', standardList: 'Catalog', loadMore: 'Load more', chain: 'The group price comes first, then the channel price, then the catalog', searchCatalog: 'Search the catalog', factorFast: 'Fast', factorFlex: 'Flex', factorUltra: 'Ultrafast', wiredTo: '{model}: {source}',
  groupPeak: 'Peak {hours}: another {rate}×', provider: 'Provider', dial: 'Price dial', perImage: 'image', perSecond: 'second', perRequest: 'call', rim: 'Groups that sell it', million: '1M tokens', allPrices: 'All prices', only: 'Only {name}', allModels: 'All models',
}
export const instrumentMessages = { zh, en }

export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))

export function useCopy() {
  const { locale } = useI18n()
  return computed(() => instrumentMessages[locale.value.startsWith('zh') ? 'zh' : 'en'])
}

/** What a price is for, in words. OpenAI keeps a written cache for 30 minutes, Anthropic for five. */
export function usePriceWord() {
  const copy = useCopy()
  return (key: SheetRowKey, platform: string) => ({
    input: copy.value.input, output: copy.value.output, cacheRead: copy.value.cacheRead, imageInput: copy.value.imageInput, imageOutput: copy.value.imageOutput,
    write: `${copy.value.write} ${platform === 'openai' ? copy.value.keep30m : copy.value.keep5m}`, write1h: `${copy.value.write} ${copy.value.keep1h}`, write12h: `${copy.value.write} ${copy.value.keep12h}`,
  })[key]
}
