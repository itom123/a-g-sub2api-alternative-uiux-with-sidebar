import overview from './overview'
import channels from './channels'
import resources from './resources'
import ops from './ops'
import audit from './audit'
import promptAudit from './promptAudit'
import plugins from './plugins'
import telegramBot from './telegramBot'

export default {
  ...overview,
  ...channels,
  ...resources,
  ...ops,
  ...audit,
  ...promptAudit,
  ...plugins,
  ...telegramBot,
}
