export default {
  compositeNote: 'Automatic import for this composite group uses its verified Codex model catalog. Use the manual setup guide for other applications.',
  title: 'Import into CC Switch', description: 'Choose the application, configured route and a model available to this key.',
  client: 'Application', route: 'Region / route', model: 'Default model', chooseModel: 'Choose a model', defaultRoute: 'Default route',
  clients: { claude: 'Claude Code', 'claude-desktop': 'Claude Desktop (third-party inference)', codex: 'Codex', gemini: 'Gemini CLI', grokbuild: 'Grok Build' },
  desktopNote: 'Requires CC Switch 4.0.26+. This switches Desktop to a separate third-party profile for Chat, Cowork and Code, with local history. Confirm in CC Switch, then fully quit and restart Desktop. It does not retain claude.ai cloud chat sync.',
  unsupported: 'The key’s client protocol is unknown or unsupported for automatic import. Use the manual setup instructions.',
  noRoutes: 'No valid HTTPS route is configured. Ask the administrator to configure the API address.',
  loading: 'Checking this key’s current model catalog…', noModels: 'No eligible models are available for this application.',
  catalogNote: 'The catalog reflects this key’s group policy; it does not guarantee current upstream capacity. Eligibility is checked again before import.',
  roles: 'Claude model roles (optional)', rolesNote: 'Choose only models this key can access. An omitted role keeps the client’s default behavior; background tasks can use different roles.',
  inheritModel: 'Leave role unspecified', preview: 'Import preview', refresh: 'Refresh models', import: 'Open CC Switch',
  keyUnavailable: 'This key is inactive, expired, masked or has no verified group. Refresh the key before importing.',
  discoveryError: 'Could not verify the key’s models. Refresh to retry; automatic import stays disabled.',
  policyChanged: 'The key, route or model policy changed. Reload the page and review your choices again.',
  importError: 'Could not recheck or open the import. Retry, and ensure a supported CC Switch version is installed.',
  handoff: 'Import link opened. Review and confirm in CC Switch; client configuration and connectivity still need verification.'
}
