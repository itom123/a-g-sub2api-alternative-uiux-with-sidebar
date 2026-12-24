export default {
  emptyTitle: '钱包暂无可用余额', lowTitle: '您的可用余额较低', available: '可用余额：{amount}。',
  frozen: '另有 {amount} 用于未完成任务的冻结款，不计入上述可用余额。',
  emptyNote: '余额为零或负数时，无法继续支付需要钱包扣款的请求；符合条件的订阅额度仍可使用。',
  thresholdNote: '此浏览器的阈值覆盖仅用于站内提醒。重置后优先使用账号通知阈值，再使用站点默认值；邮件设置仍在个人资料中管理。',
  quotaNear: '{name}：本周额度已用 {percentage}%', quotaEmpty: '{name}：本周额度已用尽',
  quotaRemaining: '本周剩余额度：{amount}。', resetAt: '下次重置：{date}。', resetUnknown: '下次重置时间尚未确认，或订阅会先于下次重置到期。',
  independentPools: '每份订阅额度独立计算。系统会先尝试其他符合条件的额度池；上述金额不能合并理解为通用可用余额。',
  overflow: {
    allowed: '已允许余额兜底。没有符合条件的订阅额度可支付时，可用钱包余额可能承担费用；仅此开关开启不代表已发生兜底扣款。',
    adminDisabled: '管理员已关闭余额兜底。没有符合条件的订阅额度时，订阅请求会停止；仅充值不会开启兜底。',
    userDisabled: '您已关闭余额兜底。没有符合条件的订阅额度时，订阅请求会停止；如需使用钱包余额，请到我的订阅检查开关。',
    unknown: '尚未确认余额兜底权限，请先到我的订阅核实，再决定是否依赖钱包余额。'
  },
  policyTitle: '额度池与余额兜底', manageOverflow: '余额兜底设置', walletTitle: '近期钱包扣款',
  walletCharge: '用量记录显示：{date} 有一笔 {amount} 从钱包扣除（{group}）。',
  walletEvidenceNote: '此记录确认过去 24\u00a0小时内发生过钱包扣款，但未记录原因为订阅兜底\u200b还是仅使用钱包的请求。',
  groupFallback: '分组 #{id}', viewUsage: '查看用量与资金来源', plans: '查看订阅方案',
  unavailable: '部分额度或资金来源信息暂未刷新成功，请刷新后再核实当前情况。'
}
