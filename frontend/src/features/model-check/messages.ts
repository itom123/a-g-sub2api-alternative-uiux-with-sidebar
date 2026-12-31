import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const zh = {
  adminOnly: '只有管理员能看到此页', views: '视图', customer: '客户视角', manage: '管理',
  about: 'AG_> 每周自己做这项测试。指纹是统计比对，不是证明，也看不出思考强度。',
  results: { match: '一致', similar: '相近版本', unconfirmed: '未确认', not_in_library: '不在指纹库', incomplete: '未完成' },
  library: '指纹库 {name}', closer: '更像 {name} {share}', closest: '最像 {name} {share}', nothing: '有效的回答太少',
  confidence: '置信度', test: '智力测试', effort: '思考强度 {level}', open: '{n} 题未完成', untested: '这一周没有测试',
  weeks: '过去 {n} 周', week: '测试日期', numbers: '{n} 个数字', questions: '题目与回答', dial: '模型', version: '第 {n} 版题目',
  keyRenewed: '换了题目', keyNow: '这次的数字', keyLibrary: '指纹库', keyOther: '更像的模型', keyRight: '答对', keyWrong: '答错', keyNone: '未完成',
  loading: '正在读取结果…', failed: '结果加载失败', empty: '还没有结果', emptyHint: '第一次测试完成后，结果显示在这里。',
  tabQuestions: '题目', tabNumbers: '数字', question: '题目', given: '回答', want: '正确答案', reply: '完整回答',
  used: '用时 {seconds} 秒 · 输出 {output} Token', thinking: '其中思考 {n}', thinkingUnknown: '思考用量未报告',
  states: { right: '答对', wrong: '答错', none: '未完成' },
  reasons: { refused: '服务商没有回答这道题。', too_slow: '五分钟内没有答完。', too_long: '回答超过了长度上限。', no_answer: '没有收到完整的回答。', not_asked: '这道题没有问到。' },
  notWrong: '不算答错。', detailFailed: '题目加载失败', round: '第 {round} 轮 · {n} / {asked} 个数字', discarded: '不计入', noNumbers: '没有可以比较的数字。',
  names: { order: '排队', liars: '真假', chain: '连算', pack: '装载', trace: '队列', calls: '递归', tour: '巡回', slide: '滑冰', lamps: '灯阵', words: '改词', choose: '选词', chinese: '中文' },
}
type Messages = { [K in keyof typeof zh]: (typeof zh)[K] extends string ? string : Record<keyof (typeof zh)[K], string> }
const en: Messages = {
  adminOnly: 'Only administrators can see this page', views: 'Views', customer: 'As a customer', manage: 'Manage',
  about: 'AG_> runs this test itself every week. The fingerprint is a statistical match, not proof, and it cannot see effort.',
  results: { match: 'Match', similar: 'Similar version', unconfirmed: 'Not confirmed', not_in_library: 'Not in the library', incomplete: 'Not completed' },
  library: 'Library: {name}', closer: 'Closer to {name} {share}', closest: 'Closest: {name} {share}', nothing: 'Too few valid replies',
  confidence: 'Confidence', test: 'Intelligence test', effort: 'Effort: {level}', open: '{n} not completed', untested: 'Not tested in that week',
  weeks: 'Past {n} weeks', week: 'Test date', numbers: '{n} numbers', questions: 'Questions', dial: 'Models', version: 'Question set {n}',
  keyRenewed: 'New questions', keyNow: 'Numbers of this test', keyLibrary: 'Library', keyOther: 'Closer model', keyRight: 'Right', keyWrong: 'Wrong', keyNone: 'Not completed',
  loading: 'Loading the results…', failed: 'Could not load the results', empty: 'No results yet', emptyHint: 'They appear here after the first test.',
  tabQuestions: 'Questions', tabNumbers: 'Numbers', question: 'Question', given: 'Answer', want: 'Right answer', reply: 'Whole reply',
  used: '{seconds} s · {output} output tokens', thinking: '{n} of them thinking', thinkingUnknown: 'thinking not reported',
  states: { right: 'Right', wrong: 'Wrong', none: 'Not completed' },
  reasons: { refused: 'The provider did not answer this question.', too_slow: 'No whole answer within five minutes.', too_long: 'The answer passed the length limit.', no_answer: 'No whole answer arrived.', not_asked: 'This question was not asked.' },
  notWrong: 'This is not a wrong answer.', detailFailed: 'Could not load the questions', round: 'Round {round} · {n} / {asked} numbers', discarded: 'not counted', noNumbers: 'There are no numbers to compare.',
  names: { order: 'Line-up', liars: 'Liars', chain: 'Sums', pack: 'Load', trace: 'Queue', calls: 'Calls', tour: 'Tour', slide: 'Ice', lamps: 'Lamps', words: 'Edit', choose: 'Choose', chinese: 'Chinese' },
}
export const checkMessages = { zh, en }
export { fill } from '@/features/model-instruments/messages'

export function useCopy() {
  const { locale } = useI18n()
  return computed(() => checkMessages[locale.value.startsWith('zh') ? 'zh' : 'en'])
}
/** A word that a newer server may send before this page knows it stays as it came. */
export const word = (list: Record<string, string>, key: string) => list[key] ?? key
