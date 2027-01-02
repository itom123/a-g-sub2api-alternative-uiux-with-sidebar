import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const zh = {
  adminOnly: '只有管理员能看到此页', views: '视图', customer: '客户视角', accounts: '账号', manage: '管理',
  about: 'AG_> 每周自己做这项测试。指纹是统计比对，不是证明，也看不出思考强度。它还比较数字的先后，不只看这两条曲线。',
  results: { match: '一致', similar: '相近版本', unconfirmed: '未确认', not_in_library: '不在指纹库', incomplete: '未完成' },
  fingerprint: '指纹', numbers: '{n} 个数字', asked: '请求的模型', wires: '直线：同一个模型\u00a0· 斜线：像另一个模型', found: '像哪个模型', others: '其他模型',
  askedFor: '请求 {name}', like: '像 {name}', unclear: '还不能判断', untested: '还没有测试', sure: '置信度 {share}', nothing: '有效的回答太少', low: '置信度不够', requests: '客户 7 天 {n} 次请求',
  endMany: '{n} 个结果像它', endOne: '1 个结果像它', endNone: '没有结果像它', press: '点一下看其中一个',
  twinAsked: '与请求的模型相比', twinFound: '与最像的模型相比', twinOther: '作对比：另一个模型',
  numberLabel: '选择一个数字，1 到 355', number: '数字 {n}', keyNow: '这次的回答', gap: '相差', points: '{n} 点', allNumbers: '全部数字',
  test: '智力测试', effort: '思考强度 {level}', questionSet: '第 {n} 版题目', tally: '答对 {right}\u00a0· 答错 {wrong}\u00a0· 未完成 {none}', readQuestion: '点一道题，看题目和回答',
  weeks: '过去 {n} 周', noWeek: '没有测试', weekRead: '{date}\u00a0· {ok} 个一致，{issue} 个像别的模型，{none} 个没有结论',
  loading: '正在读取结果…', failed: '结果加载失败', empty: '还没有结果', emptyHint: '第一次测试完成后，结果显示在这里。',
  given: '回答', want: '正确答案', reply: '完整回答', previous: '上一题', next: '下一题',
  used: '用时 {seconds} 秒\u00a0· 输出 {output} Token', thinking: '其中思考 {n}', thinkingUnknown: '思考用量未报告',
  states: { right: '答对', wrong: '答错', none: '未完成' },
  reasons: { refused: '服务商没有回答这道题。', too_slow: '五分钟内没有答完。', too_long: '回答超过了长度上限。', no_answer: '没有收到完整的回答。', not_asked: '这道题没有问到。' },
  notWrong: '不算答错。', detailFailed: '题目加载失败', answer: '第 {k} 个回答\u00a0· {n} / {asked} 个数字', discarded: '不计入', noNumbers: '没有可以比较的数字。',
  names: { order: '排队', liars: '真假', chain: '连算', pack: '装载', trace: '队列', calls: '递归', tour: '巡回', slide: '滑冰', lamps: '灯阵', words: '改词', choose: '选词', chinese: '中文' },
}
type Messages = { [K in keyof typeof zh]: (typeof zh)[K] extends string ? string : Record<keyof (typeof zh)[K], string> }
const en: Messages = {
  adminOnly: 'Only administrators can see this page', views: 'Views', customer: 'As a customer', accounts: 'Accounts', manage: 'Manage',
  about: 'AG_> runs this test itself every week. The fingerprint is a statistical match, not proof, and it cannot see effort. It also compares the order of the numbers, not only these two curves.',
  results: { match: 'Match', similar: 'Similar version', unconfirmed: 'Not confirmed', not_in_library: 'Not in the library', incomplete: 'Not completed' },
  fingerprint: 'Fingerprint', numbers: '{n} numbers', asked: 'Model asked for', wires: 'Straight: same model\u00a0· Slanted: another one', found: 'Looks like', others: 'Other models',
  askedFor: 'Asked for {name}', like: 'Like {name}', unclear: 'Not clear yet', untested: 'Not tested yet', sure: 'Confidence {share}', nothing: 'Too few valid replies', low: 'Confidence too low', requests: '{n} customer requests in 7 days',
  endMany: '{n} results look like it', endOne: '1 result looks like it', endNone: 'No result looks like it', press: 'Press to see one of them',
  twinAsked: 'Compared with the model asked for', twinFound: 'Compared with the closest model', twinOther: 'For comparison: another model',
  numberLabel: 'Choose a number, 1 to 355', number: 'Number {n}', keyNow: 'These answers', gap: 'Difference', points: '{n} points', allNumbers: 'All numbers',
  test: 'Intelligence test', effort: 'Effort {level}', questionSet: 'Question set {n}', tally: 'Right {right}\u00a0· Wrong {wrong}\u00a0· Not completed {none}', readQuestion: 'Press a question to read it and its answer',
  weeks: 'Past {n} weeks', noWeek: 'No test', weekRead: '{date}\u00a0· {ok} match, {issue} like another model, {none} without a result',
  loading: 'Loading the results…', failed: 'Could not load the results', empty: 'No results yet', emptyHint: 'They appear here after the first test.',
  given: 'Answer', want: 'Right answer', reply: 'Whole reply', previous: 'Previous', next: 'Next',
  used: '{seconds} s\u00a0· {output} output tokens', thinking: '{n} of them thinking', thinkingUnknown: 'thinking not reported',
  states: { right: 'Right', wrong: 'Wrong', none: 'Not completed' },
  reasons: { refused: 'The provider did not answer this question.', too_slow: 'No whole answer within five minutes.', too_long: 'The answer passed the length limit.', no_answer: 'No whole answer arrived.', not_asked: 'This question was not asked.' },
  notWrong: 'This is not a wrong answer.', detailFailed: 'Could not load the questions', answer: 'Answer {k}\u00a0· {n} / {asked} numbers', discarded: 'not counted', noNumbers: 'There are no numbers to compare.',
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
