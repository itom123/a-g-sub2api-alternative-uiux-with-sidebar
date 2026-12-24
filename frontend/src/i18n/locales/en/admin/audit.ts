export default {
  audit: {
    title: 'Audit Logs',
    description: 'Records management-plane operations by admins and users. Header credentials keep only their first/last characters and request bodies are redacted. Entries cannot be deleted individually; clearing all requires two-factor verification.',
    clearAll: 'Clear Logs',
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
      actorEmail: 'Actor Email',
      action: 'Action',
      clientIp: 'Client IP',
      method: 'Method',
      authMethod: 'Auth Method',
      result: 'Result',
      resultSuccess: 'Success',
      resultFailure: 'Failure',
      startTime: 'Start Time',
      endTime: 'End Time'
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
      title: 'Audit Log Details',
      actorRole: 'Role',
      methodPath: 'Method / Path',
      latency: 'Latency',
      requestId: 'Request ID',
      credential: 'Credential (masked)',
      userAgent: 'User-Agent',
      requestBody: 'Request Body (redacted)',
      extra: 'Extra'
    },
    clearConfirm: {
      title: 'Clear Audit Logs',
      message: 'Every audit log is deleted for good. This cannot be undone.\nThe clearing itself is recorded.',
      totpTitle: 'Enter Two-Factor Code',
      totpHint: 'Clearing audit logs requires a fresh TOTP verification.',
      success: 'Deleted {count} audit log(s)',
      failed: 'Failed to clear audit logs'
    }
  }
}
