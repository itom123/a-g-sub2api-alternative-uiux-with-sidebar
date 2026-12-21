export default {
  emptyTitle: 'No available wallet balance', lowTitle: 'Your available balance is low', available: 'Available balance: {amount}.',
  frozen: '{amount} is held for pending jobs and is separate from the available balance above.',
  emptyNote: 'Wallet-funded requests cannot continue with a zero or negative balance. Eligible subscription quota can still be used.',
  thresholdNote: 'This browser’s threshold override applies to in-app notices. Reset uses your account’s notification threshold, then the site default; email settings remain in Profile.',
  quotaNear: '{name}: {percentage}% of this week’s quota used', quotaEmpty: '{name}: this week’s quota is exhausted',
  quotaRemaining: 'Remaining weekly allowance: {amount}.', resetAt: 'Next reset: {date}.', resetUnknown: 'Next reset is not confirmed, or the plan expires before the next reset.',
  independentPools: 'Each subscription has its own allowance. Other eligible pools are tried first; these amounts are not a combined spendable balance.',
  overflow: {
    allowed: 'Wallet fallback is enabled. If no eligible subscription can cover a request, available wallet funds may pay. This setting alone does not mean fallback has occurred.',
    adminDisabled: 'The administrator has disabled wallet fallback. Subscription-funded requests stop when no eligible allowance remains; topping up alone does not enable fallback.',
    userDisabled: 'You have turned wallet fallback off. Subscription-funded requests stop when no eligible allowance remains. Review the switch in My subscriptions if you want to use wallet funds.',
    unknown: 'Wallet fallback permission is not confirmed. Review My subscriptions before relying on wallet funds.'
  },
  policyTitle: 'Allowance pools and balance fallback', manageOverflow: 'Review subscription and fallback settings', walletTitle: 'Recent wallet usage',
  walletCharge: 'A usage record charged {amount} to your wallet at {date} ({group}).',
  walletEvidenceNote: 'This confirms a wallet charge in the past 24 hours. The record does not identify whether it came from subscription fallback or a wallet-only request.',
  groupFallback: 'Group #{id}', viewUsage: 'Review usage and funding sources', plans: 'View subscription plans',
  unavailable: 'Some quota or funding-source information could not be refreshed. Refresh before relying on these figures.'
}
