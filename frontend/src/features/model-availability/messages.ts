export const availabilityMessages = {
  zh: {
    label: '模型状态', model: '模型', window: '近 90 分钟', state: '状态', refresh: '刷新状态', search: '搜索模型',
    all: '全部', available: '可用', issues: '异常', unknown: '待观测', stale: '已过期',
    group: '分组', allGroups: '全部分组', updated: '更新至', price: '模型与价格', loading: '正在读取模型状态…',
    staleNote: '状态更新失败或数据已过期，请勿据此判断当前可用性。',
    empty: '没有模型状态', emptyHint: '没有观测数据不代表模型不可调用。', clear: '清除筛选', loadFailed: '模型状态加载失败', reload: '重新加载',
    details: '观测说明', scope: '仅展示当前账户可查看的模型与分组。',
    basis: '依据最近 90 分钟内的实际请求，每分钟更新。可用表示近期请求表现正常；异常表示近期错误较多，不代表所有请求均失败。没有足够的近期样本时显示待观测，不代表模型不可调用。',
    observed: '最近观测', cellNone: '无请求', cells: '{window}：{ok} 段可用，{issue} 段异常，{none} 段无观测',
  },
  en: {
    label: 'Model status', model: 'Model', window: 'Last 90 minutes', state: 'Status', refresh: 'Refresh status', search: 'Search models',
    all: 'All', available: 'Up', issues: 'Issues', unknown: 'Unknown', stale: 'Out of date',
    group: 'Group', allGroups: 'All groups', updated: 'Updated', price: 'Models & prices', loading: 'Loading model status…',
    staleNote: 'The refresh failed or observations are out of date. Current availability cannot be confirmed.',
    empty: 'No model status', emptyHint: 'No observations does not mean a model cannot be called.', clear: 'Clear filters', loadFailed: 'Could not load the model status', reload: 'Reload',
    details: 'Method', scope: 'Only models and groups visible to your account are shown.',
    basis: 'Based on actual requests in the last 90 minutes, refreshed every minute. Up means recent requests performed normally; issues means elevated recent errors, not that every request fails. Too few recent samples read as unknown, which does not mean a model cannot be called.',
    observed: 'Last observed', cellNone: 'No requests', cells: '{window}: {ok} parts up, {issue} with issues, {none} without observations',
  },
} as const
