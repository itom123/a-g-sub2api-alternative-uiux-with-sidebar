import type { SubscriptionPlan } from '@/types/payment'

type TranslateFn = (key: string) => string

/**
 * The unit as the admin form writes it. The table's own default is singular ('day', migration 095) and older plans keep it;
 * 'week' and 'month' exist too. Unknown and empty units are billed by the day (psComputeValidityDays).
 */
export function validityUnitOf(unit: string | null | undefined): 'days' | 'weeks' | 'months' {
  const base = String(unit || 'day').trim().toLowerCase().replace(/s$/, '')
  return base === 'month' ? 'months' : base === 'week' ? 'weeks' : 'days'
}

/** How long a plan runs, on its own ("30 天", "1 个月"), as the admin list shows it. */
export function planValidity(plan: Pick<SubscriptionPlan, 'validity_days' | 'validity_unit'>, t: TranslateFn): string {
  const unit = validityUnitOf(plan.validity_unit)
  // "1 Month" is a button elsewhere; in a list it reads like its neighbours, "2 weeks", "30 days".
  return unit === 'months' && plan.validity_days === 1 ? t('payment.oneMonth').toLowerCase() : `${plan.validity_days} ${t(`payment.${unit}`)}`
}

/**
 * 用户侧套餐有效期后缀（"$9.9 / 月"、"$9.9 / 30 天"）。
 *
 * 管理端表单保存的单位是复数（days/weeks/months），而数据库默认值与部分
 * 历史数据是单数（day）。后端计费 psComputeValidityDays 对 week/weeks、
 * month/months 分别按 ×7、×30 天换算，其余一律按天。此前用户侧只匹配
 * 单数 'month'，管理端存的 'months' 永远落进默认分支，「1 个月」的套餐
 * 被显示成「1天」（#4607）；'weeks' 则会显示成周数的「N天」。
 *
 * 这里把单位归一化后与计费语义一一对应，保证用户看到的周期与实际
 * 生效周期一致。
 */
export function planValiditySuffix(
  plan: Pick<SubscriptionPlan, 'validity_days' | 'validity_unit'>,
  t: TranslateFn,
): string {
  const unit = validityUnitOf(plan.validity_unit)
  const days = plan.validity_days
  if (unit === 'months' && days === 1) return t('payment.perMonth')
  // 其余单位（含数据库默认的 day 与未知值）后端一律按天计费，展示保持一致。
  return `${days} ${t(`payment.${unit}`)}`
}
