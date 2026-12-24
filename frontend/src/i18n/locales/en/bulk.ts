// Changing many rows of a list at once (components/bulk).
export default {
  edit: 'Bulk edit',
  enable: 'Enable',
  disable: 'Disable',
  copyCodes: 'Copy codes',
  never: 'Never',
  selected: '{count} selected',
  selectAll: 'Select all {count}',
  tooMany: 'More than {count} rows match. Narrow the filters to select them all.',
  empty: 'Leave empty',
  emptyGroups: 'All groups are taken away from {count} accounts, and their keys in those groups stop working.',
  apply: 'Apply to {count}',
  actOn: '{act} {count}',
  progress: '{done} of {total}',
  done: '{count} updated',
  partial: '{success} updated, {failed} failed: {reason}',
  unchanged: 'Not changed. Correct the value or apply again:',
  andMore: '{names} and {count} more',
  cannotUndo: 'This cannot be undone.',
  none: 'None of the chosen rows can be changed this way.',
  modes: { add: 'Add', remove: 'Remove', replace: 'Replace' },
  problems: {
    number: 'Enter a valid value for {field}.',
    moment: 'Choose a date and time for {field}.',
    text: 'Fill in {field}.',
    groups: 'Choose at least one entry for {field}.',
    select: 'Choose a value for {field}.',
    order: 'The end has to be after the start.'
  },
  users: {
    balance: 'Adjust balance',
    subscription: 'Assign plan',
    announce: 'Announce',
    operation: 'Change',
    amountEach: 'Amount for each account',
    days: 'Validity (days)',
    balanceTotal: '{count} account × {each} = {total} | {count} accounts × {each} = {total}',
    withdrawEffect: 'The amount is taken from the balance of every account. An account with less than that stays as it is.',
    adminsStay: 'Administrator accounts cannot be deleted.',
    restrictHint: 'When on, an account keeps the public groups it has today; new ones have to be granted.',
    balanceUnknown: 'It is not certain that the last change was booked. Apply it again with the same amount and note: it is booked only once.',
    publicStaysOpen: 'This account can use every public group. Restrict its public groups to remove one.',
    hasPackage: 'This account already has the package with this term. Nothing was changed.'
  },
  groups: {
    delete: 'API keys in these groups will no longer belong to any group. This cannot be undone.',
    deleteWithPackages: 'Some of these are subscription groups: their API keys stop working and all their subscription records are deleted. This cannot be undone.'
  },
  plans: {
    validityUnit: 'Validity unit',
    fixedPrice: 'This plan sells at a fixed price. Change it in the plan itself.'
  },
  keys: {
    enable: 'Applications with these keys can send requests again.',
    disable: 'Applications with these keys stop working until you enable the keys again.',
    delete: 'Applications with these keys stop working. This cannot be undone.'
  },
  orders: {
    cancel: 'These orders can no longer be paid.',
    retry: 'Credits these paid orders again.',
    queryRefund: 'Asks the payment provider how these refunds stand.'
  },
  mcp: { revoke: 'These applications lose access to the platform. To connect one again, start a new sign-in from it.' },
  backups: {
    delete: 'These backups are deleted permanently. This cannot be undone.',
    deleteArchived: 'Some of these are monthly archives. Archive protection is removed and all chosen backups are deleted permanently. This cannot be undone.'
  },
  risk: { unban: 'These accounts can sign in and send requests again.' },
  glaud: {
    approve: 'These accounts get access to Glaud and an email about it.',
    reject: 'These requests are declined.',
    revoke: 'These accounts lose access to Glaud.'
  },
  fleet: {
    approve: 'These accounts can create a workspace.',
    reject: 'These requests are declined.'
  },
  tls: { delete: 'Accounts with these profiles fall back to the built-in default. This cannot be undone.' },
  audience: {
    types: {
      user: 'Particular users',
      subscription: 'Subscription',
      balance: 'Balance',
      recharged: 'Top-ups by the user',
      registered_days: 'Registered',
      unused_days: 'Last API use',
      email_domain: 'Email domain',
      role: 'Role'
    },
    members: { in: 'is one of', not_in: 'is none of' },
    days: { gte: 'days ago or longer', lte: 'days ago or less' },
    findUsers: 'Search name or email, or paste addresses',
    addAddresses: 'Add these {count} addresses',
    unknownAddresses: 'No account found for: {addresses}',
    moreUsers: 'Show more ({count})',
    chosenUsers: '{count} user chosen | {count} users chosen',
    reach: 'Reaches {matched} of {total} active users now',
    reachFailed: 'The number of users could not be counted.',
    problems: {
      tooManyGroups: 'At most 50 condition groups are possible.',
      tooManyConditions: 'At most 50 conditions fit in one group.',
      tooManyUsers: 'At most 1,000 users can be chosen in one condition.',
      noCondition: 'Add a condition to every group.',
      noUser: 'Choose at least one user.',
      noPackage: 'Choose at least one package.',
      noDomain: 'Enter domains such as example.com.',
      tooManyDomains: 'At most 100 domains fit in one condition.',
      chooseAudience: 'Choose who sees these announcements.',
      noRole: 'Choose a role.',
      days: 'Enter whole days from 0 to 36,500.',
      amount: 'Enter a valid amount.'
    }
  }
}
