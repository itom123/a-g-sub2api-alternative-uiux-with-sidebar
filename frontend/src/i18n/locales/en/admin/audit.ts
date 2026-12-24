export default {
  audit: {
    title: 'Audit logs',
    description: 'Records management-plane operations by admins and users. Header credentials keep only their first/last characters and request bodies are redacted. Entries cannot be deleted individually; clearing all requires two-factor verification.',
    clearAll: 'Clear logs',
    empty: 'No audit logs yet',
    noMatches: 'No matching audit logs',
    loadFailed: 'Failed to load audit logs',
    filters: {
      allMethods: 'All methods',
      allAuthMethods: 'All auth',
      allResults: 'All results',
      allTime: 'All time',
      q: 'Keyword',
      qPlaceholder: 'Path, action or actor email',
      actorEmail: 'Actor email',
      action: 'Action',
      clientIp: 'Client IP',
      method: 'Method',
      authMethod: 'Auth method',
      result: 'Result',
      resultSuccess: 'Success',
      resultFailure: 'Failure',
      startTime: 'Start time',
      endTime: 'End time'
    },
    columns: {
      time: 'Time',
      actor: 'Actor',
      action: 'Action',
      method: 'Method',
      result: 'Result',
      clientIp: 'Client IP',
      detail: 'Details'
    },
    detail: {
      title: 'Audit log details',
      actorRole: 'Role',
      methodPath: 'Method / path',
      latency: 'Latency',
      requestId: 'Request ID',
      credential: 'Credential (masked)',
      userAgent: 'User-Agent',
      requestBody: 'Request body (redacted)',
      extra: 'Extra'
    },
    clearConfirm: {
      title: 'Clear audit logs',
      message: 'Every audit log is deleted for good. This cannot be undone.\nThe clearing itself is recorded.',
      totpTitle: 'Enter two-factor code',
      totpHint: 'Clearing audit logs requires a fresh TOTP verification.',
      success: 'Deleted {count} audit log | Deleted {count} audit logs',
      failed: 'Failed to clear audit logs'
    }
  }
}
