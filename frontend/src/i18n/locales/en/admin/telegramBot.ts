export default {
  telegramBot: {
    title: 'Telegram bot',
    description: 'Let users check balance and usage in Telegram, and send alerts, daily reports and short notices.',
    setup: {
      title: 'Connection',
      description: 'Create a bot with BotFather and paste its token. Use a bot that no other program reads, such as OpenClaw: Telegram delivers a bot’s messages to only one program.',
      enabled: 'Enable bot',
      token: 'Bot token',
      tokenConfigured: 'Saved. Leave blank to keep it.',
      tokenPlaceholder: '123456789:AA…',
      proxy: 'Proxy',
      proxyHint: 'http://, https:// or socks5://. Only needed if this server cannot reach api.telegram.org.',
      newsChannel: 'News channel link',
      newsChannelHint: 'Shown to users right after they link their account.',
      group: 'Discussion group link',
      groupHint: 'Users get it with /getchatlink. Make the bot a group admin that can add members, and turn on "Request admin approval" for this link. The bot approves linked users and declines everyone else, in every group where it is an admin.',
      bot: 'Username',
      receiving: 'Receiving messages',
      lastPoll: 'Last checked',
      waiting: 'Waiting for the first check',
      off: 'Off',
      error: 'Problem',
      linkedUsers: 'Linked users',
      linkedAdmins: 'Linked admins'
    },
    notifications: {
      title: 'Notifications',
      balanceLow: 'Low-balance alerts to users',
      balanceLowHint: 'Uses the low-balance threshold from System Settings, and only when that alert is on.',
      adminAlerts: 'Account quota and ops alerts to admins',
      adminAlertsHint: 'Sent alongside the existing alert emails. Admins link Telegram in Profile → Telegram. Alerts and reports go to linked admin accounts.',
      dailyReport: 'Daily report to admins',
      reportTime: 'Send at',
      reportTimeHint: 'Server time zone: {timezone}'
    },
    loadFailed: 'Failed to load the settings',
    save: 'Save',
    saved: 'Telegram settings saved',
    test: 'Send test',
    testSent: 'Test message sent to {count} admin | Test message sent to {count} admins',
    testNoAdmins: 'No linked admins yet. Link your own account on the Profile page first.',
    notice: {
      title: 'Short notice',
      placeholder: 'e.g. From Nov 1 the Claude group rate changes from 0.8x to 1.0x.',
      send: 'Send notice',
      confirmTitle: 'Send this notice?',
      confirmMessage: 'It is sent to {count} linked user at once. | It is sent to {count} linked users at once.',
      queued: 'Sending to {count} user | Sending to {count} users',
      needsBot: 'Enable and save the bot first.'
    }
  }
}
