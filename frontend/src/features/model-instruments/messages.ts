import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const zh = {
  input: '输入', output: '输出', cache: '缓存', cacheRead: '缓存读取', cacheWrite: '缓存写入', unit: '元 / 百万 Token', unitUsd: '美元 / 百万 Token',
  model: '模型', models: '{n} 个模型', group: '分组', groups: '分组', rate: '倍率', state: '状态', source: '来源', updated: '更新',
  log: '对数', linear: '等距', scale: '刻度', overview: '一览', unpublished: '报价未公开', otherUnit: '按张或按次计费',
  served: '由 {model} 应答并计费', copy: '复制模型名', copied: '已复制', createKey: '创建密钥', close: '关闭', open: '查看 {model}',
  context: '上下文', peak: '高峰时段', peakLine: '{days} {hours}，价格 ×{rate}', peakShort: '高峰 ×{rate}', peakNow: '现在是高峰，按 ×{rate} 计费', weekdays: '工作日', daily: '每天', now: '现在', standard: '标准时段',
  keep5m: '5 分钟', keep30m: '30 分钟', keep1h: '1 小时', keep12h: '12 小时', firstToken: '平均首字', seconds: '秒',
  available: '可用', issues: '异常', none: '无请求', stale: '已过期', all: '全部', last24h: '近 24 小时', range: '时间范围',
  ranges: { '90m': '90 分钟', '24h': '24 小时', '7d': '7 天', '30d': '30 天' }, successRate: '成功率',
  strip: '{model}，{range}：{ok} 段可用，{issue} 段异常，{none} 段无请求', noStatus: '这段时间没有请求', statusFailed: '模型状态加载失败',
  statusStale: '状态更新失败或数据已过期，请勿据此判断当前可用性。', loadingStatus: '正在读取模型状态…',
  ratio: '输出是输入的 {n} 倍', step: '每 {n} 格价格 ×10', outerFirst: '最外圈是 1', density: '价格由浅到深',
  replay: '按真实速度播放', stop: '停止', fastest: '最快在前', calledName: '调用名', answers: '应答并计费的模型', prices: '本组价格',
  metered: '按量', subscription: '订阅', exclusive: '专属', has: '可用', hasNot: '不可用',
  zero: '归零', off: '有偏差', reference: '参考价', charged: '计费价', difference: '计费价与参考价之差', noReference: '无参考价',
  manual: '手工', catalog: '目录', noCard: '无价卡', noCardHint: '分组提供此模型，但渠道定价里没有它的价格卡。', maintain: '维护报价',
  yuan: '人民币', dollar: '美元', currency: '币种', search: '搜索模型', noMatch: '没有符合条件的模型', clear: '清除筛选', refresh: '刷新',
  groupsWithIt: '{n} 个分组', allGroups: '全部分组', sortBy: '按{name}排序', details: '明细', channel: '渠道',
}
type Messages = { [K in keyof typeof zh]: (typeof zh)[K] extends string ? string : Record<keyof (typeof zh)[K], string> }
const en: Messages = {
  input: 'Input', output: 'Output', cache: 'Cache', cacheRead: 'Cache read', cacheWrite: 'Cache write', unit: 'CNY / 1M tokens', unitUsd: 'USD / 1M tokens',
  model: 'Model', models: '{n} models', group: 'Group', groups: 'Groups', rate: 'Rate', state: 'Status', source: 'Source', updated: 'Updated',
  log: 'Log', linear: 'Linear', scale: 'Scale', overview: 'Overview', unpublished: 'Price not published', otherUnit: 'Billed per image or call',
  served: 'Answered and billed as {model}', copy: 'Copy model name', copied: 'Copied', createKey: 'Create a key', close: 'Close', open: 'Open {model}',
  context: 'Context', peak: 'Peak hours', peakLine: '{days} {hours}, price ×{rate}', peakShort: 'Peak ×{rate}', peakNow: 'Peak hours now: ×{rate}', weekdays: 'Weekdays', daily: 'Every day', now: 'Now', standard: 'Standard hours',
  keep5m: '5 min', keep30m: '30 min', keep1h: '1 h', keep12h: '12 h', firstToken: 'Average first token', seconds: 'Seconds',
  available: 'Up', issues: 'Issues', none: 'No requests', stale: 'Out of date', all: 'All', last24h: 'Last 24 hours', range: 'Time range',
  ranges: { '90m': '90 min', '24h': '24 h', '7d': '7 days', '30d': '30 days' }, successRate: 'Success',
  strip: '{model}, {range}: {ok} parts up, {issue} with issues, {none} without requests', noStatus: 'No requests in this time', statusFailed: 'Could not load the model status',
  statusStale: 'The refresh failed or the data is out of date. Current availability cannot be confirmed.', loadingStatus: 'Loading model status…',
  ratio: 'Output costs {n} times the input', step: 'Every {n} steps: price ×10', outerFirst: '1 is the outer ring', density: 'Price, light to dark',
  replay: 'Play at real speed', stop: 'Stop', fastest: 'Fastest first', calledName: 'Name you call', answers: 'Model that answers and is billed', prices: 'Group prices',
  metered: 'Metered', subscription: 'Subscription', exclusive: 'Exclusive', has: 'Available', hasNot: 'Not available',
  zero: 'At zero', off: 'Off', reference: 'Reference', charged: 'Charged', difference: 'Charged price against the reference', noReference: 'No reference',
  manual: 'Manual', catalog: 'Catalog', noCard: 'No card', noCardHint: 'A group offers this model, but channel pricing has no price card for it.', maintain: 'Maintain prices',
  yuan: 'CNY', dollar: 'USD', currency: 'Currency', search: 'Search models', noMatch: 'No matching models', clear: 'Clear filters', refresh: 'Refresh',
  groupsWithIt: '{n} groups', allGroups: 'All groups', sortBy: 'Sort by {name}', details: 'Details', channel: 'Channel',
}
export const instrumentMessages = { zh, en }

export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''))

export function useCopy() {
  const { locale } = useI18n()
  return computed(() => instrumentMessages[locale.value.startsWith('zh') ? 'zh' : 'en'])
}
