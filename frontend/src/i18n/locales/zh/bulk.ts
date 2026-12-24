// 一次修改列表中的多行（components/bulk）。
export default {
  edit: '批量编辑',
  enable: '启用',
  disable: '禁用',
  copyCodes: '复制代码',
  never: '永不过期',
  selected: '已选择 {count} 项',
  selectAll: '全选 {count} 项',
  tooMany: '符合条件的超过 {count} 项，请缩小筛选范围后再全选。',
  empty: '清空',
  emptyGroups: '将移除 {count} 个账号的全部分组，这些分组下的密钥会停止工作。',
  apply: '应用到 {count} 项',
  actOn: '{act} {count}',
  progress: '{done} / {total}',
  done: '已更新 {count} 项',
  partial: '已更新 {success} 项，{failed} 项失败：{reason}',
  unchanged: '以下项目未更改，可修改后再次提交：',
  andMore: '{names} 等，另有 {count} 项',
  cannotUndo: '此操作无法撤销。',
  none: '所选项目均不适用此操作。',
  modes: { add: '添加', remove: '移除', replace: '替换' },
  problems: {
    number: '请为「{field}」输入有效数值。',
    moment: '请为「{field}」选择日期和时间。',
    text: '请填写「{field}」。',
    groups: '请为「{field}」至少选择一项。',
    select: '请为「{field}」选择一个值。',
    order: '结束时间必须晚于开始时间。'
  },
  users: {
    balance: '调整余额',
    subscription: '分配订阅',
    announce: '发布公告',
    operation: '操作',
    amountEach: '每个账号的金额',
    days: '有效期（天）',
    balanceTotal: '{count} 个账号 × {each} = {total}',
    withdrawEffect: '将从每个账号的余额中扣除此金额。余额不足的账号不会变动。',
    adminsStay: '管理员账号不能删除。',
    restrictHint: '开启后，账号保留当前可用的公开分组；新增的公开分组需要单独授权。',
    balanceUnknown: '无法确认上次调整是否已入账。请用相同的金额和备注再次提交，不会重复入账。',
    publicStaysOpen: '此账号可使用全部公开分组。如需移除，请先限制其可访问的公开分组。',
    hasPackage: '此账号已有相同期限的该套餐，未作更改。'
  },
  groups: {
    delete: '这些分组的 API 密钥将不再属于任何分组。此操作无法撤销。',
    deleteWithPackages: '其中包含订阅分组：绑定的 API 密钥会失效，相关订阅记录会一并删除。此操作无法撤销。'
  },
  plans: {
    validityUnit: '有效期单位',
    fixedPrice: '此套餐按固定价格出售，请在套餐中单独修改。'
  },
  keys: {
    enable: '使用这些密钥的应用可以重新发送请求。',
    disable: '使用这些密钥的应用将停止工作，直到重新启用。',
    delete: '使用这些密钥的应用将停止工作。此操作无法撤销。'
  },
  orders: {
    cancel: '取消后，这些订单将无法继续支付。',
    retry: '将为这些已付款的订单重新入账。',
    queryRefund: '将向支付渠道查询这些退款的状态。'
  },
  mcp: { revoke: '这些应用将失去平台访问权限。如需再次连接，请从该应用重新发起登录授权。' },
  backups: {
    delete: '这些备份将被永久删除。此操作无法撤销。',
    deleteArchived: '其中包含月度归档备份：将解除归档保护，并永久删除所选的全部备份。此操作无法撤销。'
  },
  risk: { unban: '这些账号可以重新登录并发送请求。' },
  glaud: {
    approve: '这些账号将获得 Glaud 使用权限，并收到通知邮件。',
    reject: '这些申请将被拒绝。',
    revoke: '这些账号将失去 Glaud 使用权限。'
  },
  fleet: {
    approve: '这些账号将可以创建工作区。',
    reject: '这些申请将被拒绝。'
  },
  tls: { delete: '使用这些模板的账号将回退到内置默认值。此操作无法撤销。' },
  audience: {
    types: {
      user: '指定用户',
      subscription: '订阅套餐',
      balance: '余额',
      recharged: '用户自助充值',
      registered_days: '注册时间',
      unused_days: '最近调用 API',
      email_domain: '邮箱域名',
      role: '角色'
    },
    members: { in: '属于', not_in: '不属于' },
    days: { gte: '天前或更早', lte: '天以内' },
    findUsers: '搜索名称或邮箱，也可粘贴多个邮箱',
    addAddresses: '添加这 {count} 个邮箱',
    unknownAddresses: '未找到对应账号：{addresses}',
    moreUsers: '显示更多（{count}）',
    chosenUsers: '已选 {count} 个用户',
    reach: '当前可触达 {matched} / {total} 个启用中的用户',
    reachFailed: '无法统计用户数量。',
    problems: {
      tooManyGroups: '最多可设置 50 个条件组。',
      tooManyConditions: '每个条件组最多 50 个条件。',
      tooManyUsers: '每个条件最多可选择 1,000 个用户。',
      noCondition: '请为每个条件组添加条件。',
      noUser: '请至少选择一个用户。',
      noPackage: '请至少选择一个套餐。',
      noDomain: '请输入域名，例如 example.com。',
      tooManyDomains: '每个条件最多 100 个域名。',
      chooseAudience: '请选择这些公告的展示对象。',
      noRole: '请选择角色。',
      days: '请输入 0 到 36,500 之间的整数天数。',
      amount: '请输入有效金额。'
    }
  }
}
