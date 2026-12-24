export default {
  audit: {
    title: '操作日志',
    description: '记录管理员与用户的管理面操作，请求头凭证仅保留首尾、请求体已脱敏。日志无法单条删除，全量清理需二次验证。',
    clearAll: '清空日志',
    empty: '暂无操作日志',
    noMatches: '没有符合条件的操作日志',
    loadFailed: '操作日志加载失败',
    filters: {
      allMethods: '全部请求方法',
      allAuthMethods: '全部认证方式',
      allResults: '全部结果',
      allTime: '全部时间',
      q: '关键字',
      qPlaceholder: '路径、动作、操作者邮箱',
      actorEmail: '操作者邮箱',
      action: '动作',
      clientIp: '客户端 IP',
      method: '请求方法',
      authMethod: '认证方式',
      result: '结果',
      resultSuccess: '成功',
      resultFailure: '失败',
      startTime: '开始时间',
      endTime: '结束时间'
    },
    columns: {
      time: '时间',
      actor: '操作者',
      action: '动作',
      method: '方法',
      result: '结果',
      clientIp: '客户端 IP',
      detail: '详情'
    },
    detail: {
      title: '操作日志详情',
      actorRole: '角色',
      methodPath: '方法 / 路径',
      latency: '耗时',
      requestId: '请求 ID',
      credential: '凭证（掩码）',
      userAgent: 'User-Agent',
      requestBody: '请求体（已脱敏）',
      extra: '附加信息'
    },
    clearConfirm: {
      title: '清空操作日志',
      message: '全部操作日志永久删除，无法恢复。\n清空这一步本身会留下记录。',
      totpTitle: '输入二次验证码',
      totpHint: '清空操作日志需要二次验证码。',
      success: '已删除 {count} 条操作日志',
      failed: '清空操作日志失败'
    }
  }
}
