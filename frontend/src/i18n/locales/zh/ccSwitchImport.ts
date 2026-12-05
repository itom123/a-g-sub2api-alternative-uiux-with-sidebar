export default {
  title: '导入 CC Switch', description: '选择目标应用、已配置的线路，以及当前 Key 可用的模型。',
  client: '目标应用', route: '地区／线路', model: '默认模型', chooseModel: '选择模型', defaultRoute: '默认线路',
  clients: { claude: 'Claude Code', 'claude-desktop': 'Claude Desktop（第三方推理）', codex: 'Codex', gemini: 'Gemini CLI', grokbuild: 'Grok Build' },
  desktopNote: '需要 CC Switch 4.0.26+。此操作将 Desktop 切换到独立的第三方配置，用于 Chat、Cowork 和 Code，历史保存在本机。在 CC Switch 确认后，请完全退出并重启 Desktop；此模式不保留 claude.ai 云端聊天同步。',
  unsupported: '无法确认此 Key 的客户端协议，或暂不支持自动导入。请使用手动配置说明。',
  compositeNote: '此复合分组使用已核实的 Codex 模型目录进行自动导入；其他应用请按手动配置说明接入。',
  noRoutes: '尚未配置有效的 HTTPS 线路，请联系管理员设置 API 地址。',
  loading: '正在核实此 Key 的当前模型目录…', noModels: '此应用暂无可导入的模型。',
  catalogNote: '目录反映当前 Key 的分组策略，不代表上游此刻一定有可用容量。导入前将再次核实权限。',
  roles: 'Claude 模型角色（可选）', rolesNote: '仅可选择此 Key 可访问的模型。未指定的角色沿用客户端默认行为；后台任务可能使用不同角色。',
  inheritModel: '不指定此角色', preview: '导入预览', refresh: '刷新模型', import: '打开 CC Switch',
  keyUnavailable: '此 Key 已停用、过期、被遮盖或缺少已核实的分组，请刷新 Key 后重试。',
  discoveryError: '无法核实此 Key 的模型，请刷新重试；自动导入暂不可用。',
  policyChanged: 'Key、线路或模型策略已有变化，请刷新页面后重新确认选择。',
  importError: '无法完成核实或打开导入，请重试并确认已安装支持此功能的 CC Switch。',
  handoff: '已打开导入链接。请在 CC Switch 核对并确认；客户端配置与实际连接仍需验证。'
}
