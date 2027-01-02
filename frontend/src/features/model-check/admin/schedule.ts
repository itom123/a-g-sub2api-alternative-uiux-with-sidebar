import type { ModelCheckAccount, ModelCheckAccountPlan } from '@/api/admin/modelCheck'

/** 90 days. The server has the same limit. */
export const MOST = 90 * 24
export type Mode = 'follow' | 'own' | 'never'

export const modeOf = (plan: ModelCheckAccountPlan, id: number): Mode => { const own = plan.own[id]; return own === undefined ? 'follow' : own === 0 ? 'never' : 'own' }
/** Hours from one test of the account to the next, as the plan says. 0 is never. */
export const hoursOf = (plan: ModelCheckAccountPlan, account: Pick<ModelCheckAccount, 'id' | 'strange'>) => plan.own[account.id] ?? (account.strange ? plan.strange : plan.every)
const valid = (hours: number) => Number.isInteger(hours) && hours >= 1 && hours <= MOST
export const isValid = (plan: ModelCheckAccountPlan) => valid(plan.every) && valid(plan.strange) && Object.values(plan.own).every(hours => hours === 0 || valid(hours))
export const testsInAWeek = (plan: ModelCheckAccountPlan, accounts: ModelCheckAccount[]) => Math.round(accounts.reduce((sum, one) => { const hours = hoursOf(plan, one); return sum + (hours ? 168 / hours : 0) }, 0))
