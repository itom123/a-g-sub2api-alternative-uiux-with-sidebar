export default {
  batchImageGuide: {
    title: 'Batch images',
    description: 'Submit multiple prompts in one job and download the generated images when complete'
  },
  // Home Page
  home: {
    viewOnGithub: 'View on GitHub',
    viewDocs: 'View Documentation',
    switchToLight: 'Switch to Light Mode',
    switchToDark: 'Switch to Dark Mode',
    dashboard: 'Dashboard',
    live: { command: 'agctl status --live', pass: 'API is healthy', part: 'API partly disrupted', fail: 'API disrupted', unknown: 'API data incomplete' },
    login: 'Sign in',
    plaza: 'Models',
    journey: {
      pause: 'Pause the animation', play: 'Play the animation', faster: 'Fast forward',
      pure: { big: 'Never\ndiluted', small: 'Forwarded 1:1,\nno hidden billing' },
      home: { big: 'Home\nbroadband', small: 'Native UK and\nEuropean home lines' },
      steady: { big: 'The most\nstable', small: 'Every AI model\nin one place' },
      private: { big: 'Private\nand safe', small: 'Pure, transparent\nforwarding' },
      latest: { big: 'Latest\nmodels', small: 'One click\nto use them' },
      credit: { big: 'Never\nexpires', small: 'Your balance stays,\npay for what you use' },
      start: { big: 'Start\nfree', small: 'Create an account\nand begin' }
    },
    getStarted: 'Get Started',
    goToDashboard: 'Go to Dashboard',
    // User-focused value proposition
    heroSubtitle: 'One Key, All AI Models',
    heroDescription: 'No need to manage multiple subscriptions. Access Claude, GPT, Gemini and more with a single API key',
    tags: {
      subscriptionToApi: 'Subscription to API',
      stickySession: 'Session Persistence',
      realtimeBilling: 'Pay As You Go'
    },
    // Pain points section
    painPoints: {
      title: 'Sound Familiar?',
      items: {
        expensive: {
          title: 'High Subscription Costs',
          desc: 'Paying for multiple AI subscriptions that add up every month'
        },
        complex: {
          title: 'Account Chaos',
          desc: 'Managing scattered accounts and API keys across different platforms'
        },
        unstable: {
          title: 'Service Interruptions',
          desc: 'Single accounts hitting rate limits and disrupting your workflow'
        },
        noControl: {
          title: 'No Usage Control',
          desc: "Can't track where your money goes or limit team member usage"
        }
      }
    },
    // Solutions section
    solutions: {
      title: 'We Solve These Problems',
      subtitle: 'Three simple steps to stress-free AI access'
    },
    features: {
      unifiedGateway: 'One-Click Access',
      unifiedGatewayDesc: 'Get a single API key to call all connected AI models. No separate applications needed.',
      multiAccount: 'Always Reliable',
      multiAccountDesc: 'Smart routing across multiple upstream accounts with automatic failover. Say goodbye to errors.',
      balanceQuota: 'Pay What You Use',
      balanceQuotaDesc: 'Usage-based billing with quota limits. Full visibility into team consumption.'
    },
    // Comparison section
    comparison: {
      title: 'Why Choose Us?',
      headers: {
        feature: 'Comparison',
        official: 'Official Subscriptions',
        us: 'Our Platform'
      },
      items: {
        pricing: {
          feature: 'Pricing',
          official: 'Fixed monthly fee, pay even if unused',
          us: 'Pay only for what you use'
        },
        models: {
          feature: 'Model Selection',
          official: 'Single provider only',
          us: 'Switch between models freely'
        },
        management: {
          feature: 'Account Management',
          official: 'Manage each service separately',
          us: 'Unified key, one dashboard'
        },
        stability: {
          feature: 'Stability',
          official: 'Single account rate limits',
          us: 'Multi-account pool, auto-failover'
        },
        control: {
          feature: 'Usage Control',
          official: 'Not available',
          us: 'Quotas & detailed analytics'
        }
      }
    },
    providers: {
      title: 'Supported AI Models',
      description: 'One API, Multiple Choices',
      supported: 'Supported',
      soon: 'Soon',
      claude: 'Claude',
      gemini: 'Gemini',
      antigravity: 'Antigravity',
      more: 'More'
    },
    // CTA section
    cta: {
      title: 'Ready to Get Started?',
      description: 'Sign up now and get free trial credits to experience seamless AI access',
      button: 'Sign Up Free'
    },
    footer: {
      allRightsReserved: 'All rights reserved.'
    }
  },

  // Key Usage Query Page
  keyUsage: {
    title: 'API key usage',
    subtitle: 'Check spending and usage for one API key.',
    placeholder: 'Enter API key',
    query: 'Query',
    querying: 'Querying…',
    privacyNote: 'Your key goes to the usage service. This page does not save it.',
    dateRange: 'Model usage range',
    active: 'Active',
    exhausted: 'Quota used up',
    expired: 'Expired',
    unknown: 'Unknown',
    resetAfter: 'Resets in {time}',
    invalidRange: 'Choose both dates. The end date must be on or after the start date.',
    daysHours: '{days}d {hours}h',
    hoursMinutes: '{hours}h {minutes}m',
    minutes: '{minutes} min',
    dateRangeToday: 'Today',
    dateRange7d: '7 days',
    dateRange30d: '30 days',
    dateRange90d: '90 days',
    dateRangeCustom: 'Custom',
    apply: 'Apply',
    used: 'used',
    detailInfo: 'Key details',
    tokenStats: 'Usage summary',
    dailyDetail: 'Daily usage',
    modelStats: 'Usage by model',
    // Table headers
    date: 'Date',
    model: 'Model',
    requests: 'Requests',
    inputTokens: 'Input tokens',
    outputTokens: 'Output tokens',
    cacheReadTokens: 'Cache read',
    cacheWriteTokens: 'Cache write',
    totalTokens: 'Total tokens',
    cost: 'Cost',
    // Status
    quotaMode: 'API key quota',
    walletBalance: 'Wallet balance',
    // Ring card titles
    totalQuota: 'Total quota',
    limit5h: '5-hour limit',
    limitDaily: 'Daily limit',
    limit7d: '7-day limit',
    limitWeekly: 'Weekly limit',
    limitMonthly: 'Monthly limit',
    // Detail rows
    remainingQuota: 'Remaining quota',
    expiresAt: 'Expires',
    todayExpires: '(expires today)',
    daysLeft: '({days} day left) | ({days} days left)',
    usedQuota: 'Used Quota',
    resetNow: 'Resetting soon',
    subscriptionType: 'Subscription type',
    billingType: 'Billing type',
    subscriptionExpires: 'Subscription expires',
    // Usage stat cells
    todayRequests: 'Requests today',
    todayInputTokens: 'Input today',
    todayOutputTokens: 'Output today',
    todayTokens: 'Tokens today',
    todayCacheCreation: 'Cache writes today',
    todayCacheRead: 'Cache reads today',
    todayCost: 'Cost today',
    rpmTpm: 'RPM / TPM',
    allTime: 'All time',
    totalRequests: 'Total Requests',
    totalInputTokens: 'Total Input',
    totalOutputTokens: 'Total Output',
    totalTokensLabel: 'Total Tokens',
    totalCacheCreation: 'Total cache writes',
    totalCacheRead: 'Total cache reads',
    totalCost: 'Total Cost',
    avgDuration: 'Average duration',
    // Messages
    enterApiKey: 'Please enter an API Key',
    querySuccess: 'Query successful',
    queryFailed: 'Query failed',
    queryFailedRetry: 'Query failed, please try again later',
    noDailyUsage: 'No daily usage data',
  },

  // Setup Wizard
  setup: {
    title: 'AG_> Setup',
    description: 'Configure your AG_> instance',
    database: {
      host: 'Host',
      port: 'Port',
      username: 'Username',
      password: 'Password',
      databaseName: 'Database name',
      sslMode: 'SSL mode',
      ssl: {
        disable: 'Disable',
        require: 'Require',
        verifyCa: 'Verify CA',
        verifyFull: 'Verify Full'
      }
    },
    redis: {
      host: 'Host',
      port: 'Port',
      username: 'Username',
      password: 'Password',
      database: 'Database',
      usernamePlaceholder: 'Default user if empty',
      enableTls: 'Enable TLS',
      enableTlsHint: 'Use TLS when connecting to Redis (public CA certs)'
    },
    admin: {
      title: 'Admin account',
      email: 'Email',
      password: 'Password',
      confirmPassword: 'Confirm password',
      passwordPlaceholder: 'At least 8 characters',
      passwordMismatch: 'Passwords do not match'
    },
    ready: {
      title: 'Review',
      database: 'Database',
      redis: 'Redis',
      adminEmail: 'Admin email'
    },
    status: {
      testing: 'Testing…',
      success: 'Connected',
      testConnection: 'Test connection',
      installing: 'Installing…',
      completeInstallation: 'Install',
      completed: 'Installation completed!',
      redirecting: 'Redirecting to login page…',
      restarting: 'Service is restarting, please wait…',
      timeout: 'Service restart is taking longer than expected. Please refresh the page manually.'
    }
  },

  // Common
}
