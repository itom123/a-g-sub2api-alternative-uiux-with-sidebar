import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const zh = {
  plan: '每周测试', on: '自动运行', weekday: '星期（UTC）', time: '时间（UTC）', key: '内部密钥', noKey: '选择密钥',
  keyHint: '只能选管理员自己的密钥。它的请求不计入公开的模型状态。', modelBudget: '每个模型的输出上限', runBudget: '每次运行的输出上限', budgetHint: '输出 Token，含思考。到上限就停。',
  next: '下次 {time}（你的时间）', off: '自动运行已关闭', release: '21:20 到 22:35（UTC）是发布时间，请选别的时间。', needKey: '先选择内部密钥，再打开自动运行。', needModel: '至少选择一个模型。',
  weekdays: ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'],
  model: '模型', effort: '思考强度（题目）', entry: '指纹库里的名称', auto: '按名称', add: '添加模型', runNow: '现在测试', remove: '移除', saved: '已保存', started: '已开始，结果会出现在运行记录里。',
  runs: '运行记录', when: '时间', kind: '类型', state: '状态', outcome: '结果', tokens: 'Token（输入 / 输出）', output: '输出 Token', actions: '操作', noRuns: '还没有运行', stop: '停止', stopped: '已要求停止', details: '详情', hide: '对用户隐藏', show: '对用户显示', hidden: '已隐藏', shown: '已显示',
  kinds: { weekly: '每周', single: '单个', account: '账号' },
  provider: '服务商', share: '过去 7 天，{share} 的请求由不一致的账号回答', shareNone: '每个测过的账号都一致', shareQuiet: '{n} 个账号像别的模型，过去 7 天没有客户请求', shareUnclear: '没有账号像别的模型，{n} 个还不能判断', daily: '每天测试', shareOpen: '还没有账号的测试结果', matched: '{k} / {n} 个模型一致', noCustomers: '不接客户', past: '过去 {n} 次测试',
  retest: '测试 {name}', retestHint: '每个模型 3 到 9 个回答，只发给这个账号', testing: '正在测试 {name}…', otherRun: '另一个测试正在运行', noRoom: '这个账号现在太忙、接近上限或已停用。请稍后再试。', accountsFailed: '账号的结果加载失败', accountsEmpty: '没有可以测试的账号', accountsAbout: '每个账号每周自动测一次，像别的模型的每天一次，直到连续两次一致。新账号一加进来就会被测试：有了结果再给它客户。结果只有管理员能看到，不会自动停用账号。',
  runStates: { queued: '等待', running: '运行中', finished: '完成', stopped: '已停止', failed: '失败', skipped: '已跳过' },
  library: '指纹库', libraryDate: '数据日期', libraryModels: '模型数', libraryCommit: '版本', libraryChecked: '上次检查', never: '尚未检查', libraryProblem: '新数据没有采用',
  loadFailed: '管理数据加载失败', run: '{date} 的运行', score: '智力测试', confidence: '置信度', closest: '最像', stopWhy: '提前停止', requests: '请求', part: '部分', status: '结果', by: '应答模型', seconds: '秒', attempts: '次数', reason: '原因', numbers: '数字 {round}-{slot}', question: '题目 {n}', refresh: '刷新', note: '说明',
  stops: { failures: '连续失败', budget: '模型上限', run_budget: '总上限', no_room: '账号太忙', cancelled: '手动停止' },
  statuses: { ok: '完整', refused: '被拒绝', timeout: '超时', connection: '连接中断', busy: '繁忙', rejected: '请求被退回', failed: '服务错误', cut: '超过长度', empty: '空回答', cancelled: '已取消' },
}
type Messages = { [K in keyof typeof zh]: (typeof zh)[K] extends string ? string : (typeof zh)[K] extends string[] ? string[] : Record<keyof (typeof zh)[K], string> }
const en: Messages = {
  plan: 'Weekly test', on: 'Run by itself', weekday: 'Day (UTC)', time: 'Time (UTC)', key: 'Internal key', noKey: 'Choose a key',
  keyHint: "Only an administrator's own key. Its requests do not count in the public model status.", modelBudget: 'Output limit for a model', runBudget: 'Output limit for a run', budgetHint: 'Output tokens with thinking. The test stops at the limit.',
  next: 'Next {time} (your time)', off: 'The weekly run is off', release: 'From 21:20 to 22:35 UTC the server takes releases. Choose another time.', needKey: 'Choose the internal key first, then turn the weekly run on.', needModel: 'Choose at least one model.',
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  model: 'Model', effort: 'Effort (questions)', entry: 'Name in the library', auto: 'By name', add: 'Add model', runNow: 'Test now', remove: 'Remove', saved: 'Saved', started: 'Started. The result appears in the list of runs.',
  runs: 'Runs', when: 'Time', kind: 'Type', state: 'State', outcome: 'Result', tokens: 'Tokens (in / out)', output: 'Output tokens', actions: 'Actions', noRuns: 'No runs yet', stop: 'Stop', stopped: 'The run was asked to stop', details: 'Details', hide: 'Hide from users', show: 'Show to users', hidden: 'Hidden', shown: 'Shown',
  kinds: { weekly: 'Weekly', single: 'One model', account: 'Account' },
  provider: 'Provider', share: '{share} of the requests in 7 days went to accounts that look like another model', shareNone: 'Every tested account matches', shareQuiet: '{n} accounts look like another model, without customer requests in 7 days', shareUnclear: 'No account looks like another model, {n} not clear yet', daily: 'Tested daily', shareOpen: 'No account has a result yet', matched: '{k} of {n} models match', noCustomers: 'No customers', past: 'Past {n} tests',
  retest: 'Test {name}', retestHint: '3 to 9 replies for each model, sent to this account only', testing: 'Testing {name}…', otherRun: 'Another test is running', noRoom: 'This account is too busy, near its limit or stopped. Try again later.', accountsFailed: 'Could not load the accounts', accountsEmpty: 'There is no account to test', accountsAbout: 'Every account is tested once a week by itself, and every day while it looks like another model, until it matches twice in a row. A new account is tested as soon as it is added: give it customers when its result is there. Only administrators see the results, and no account is ever turned off by itself.',
  runStates: { queued: 'Waiting', running: 'Running', finished: 'Finished', stopped: 'Stopped', failed: 'Failed', skipped: 'Skipped' },
  library: 'Fingerprint library', libraryDate: 'Data from', libraryModels: 'Models', libraryCommit: 'Version', libraryChecked: 'Last check', never: 'Not checked yet', libraryProblem: 'Newer data not adopted',
  loadFailed: 'Could not load the management data', run: 'Run of {date}', score: 'Intelligence test', confidence: 'Confidence', closest: 'Closest', stopWhy: 'Ended early', requests: 'Requests', part: 'Part', status: 'Result', by: 'Answered by', seconds: 'Seconds', attempts: 'Attempts', reason: 'Reason', numbers: 'Numbers {round}-{slot}', question: 'Question {n}', refresh: 'Refresh', note: 'Note',
  stops: { failures: 'Repeated failures', budget: 'Model limit', run_budget: 'Run limit', no_room: 'Accounts busy', cancelled: 'Stopped by hand' },
  statuses: { ok: 'Complete', refused: 'Refused', timeout: 'Too slow', connection: 'Connection lost', busy: 'Busy', rejected: 'Request rejected', failed: 'Server error', cut: 'Too long', empty: 'Empty', cancelled: 'Cancelled' },
}
export const adminMessages = { zh, en }

export function useAdminCopy() {
  const { locale } = useI18n()
  return computed(() => adminMessages[locale.value.startsWith('zh') ? 'zh' : 'en'])
}
