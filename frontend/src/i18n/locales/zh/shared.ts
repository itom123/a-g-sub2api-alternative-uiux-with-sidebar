import monitorHealth from './monitorHealth'
import priceCompare from './priceCompare'
import catalog from './catalog'
import fleet from './fleet'
import serviceNotices from './serviceNotices'
import ccSwitchImport from './ccSwitchImport'
import glaud from './glaud'
import arcade from './arcade'
import adminAccessKeys from './adminAccessKeys'
import mcp from './mcp'
import desktop from './desktop'
import harness from './harness'
import landing from './landing'
import common from './common'
import dashboard from './dashboard'
import channelMonitorV2 from './channelMonitorV2'
import batchImage from './batchImage'
import admin from './admin/shared'
import misc from './misc'
import connections from './connections'
import telegramBot from './telegramBot'
import accountInsights from './accountInsights'
import engagement from './engagement'
import ipCheck from './ipCheck'
import chartKey from './chartKey'
import bulk from './bulk'

export default {
  monitorHealth,
  priceCompare,
  catalog,
  fleet,
  serviceNotices,
  ccSwitchImport,
  glaud,
  arcade,
  adminAccessKeys,
  mcp,
  desktop,
  harness,
  ...landing,
  ...common,
  ...dashboard,
  ...channelMonitorV2,
  ...batchImage,
  admin,
  ...misc,
  ...connections,
  ...telegramBot,
  accountInsights,
  engagement,
  ipCheck,
  chartKey,
  bulk,
}
