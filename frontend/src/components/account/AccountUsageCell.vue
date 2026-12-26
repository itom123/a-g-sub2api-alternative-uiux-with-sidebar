<template>
  <div ref="rootRef" class="ag-usage-stack" :aria-busy="showUsageWindows ? loading || activeQueryLoading : undefined">
    <!-- The details of an account's usage as rooms (AccountUsageDisclosure.vue holds the panel): what the provider says in
         bands, its windows side by side, today's traffic, then what can be done as the floor. The table row reads the same
         figures through useUsageNote and the windows' own summaries. -->
    <!-- Anthropic OAuth and Setup Token accounts: fetch real usage data -->
    <template v-if="showUsageWindows && account.platform === 'anthropic' && (account.type === 'oauth' || account.type === 'setup-token')">
      <p v-if="loading && !usageInfo" class="ag-usage-band" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="error" class="ag-usage-band" role="alert" data-tone="crit">{{ error }}</p>
      <template v-else-if="usageInfo">
        <!-- API error (degraded response) -->
        <p v-if="usageInfo.error" class="ag-usage-band" role="alert" data-tone="warn">{{ usageInfo.error }}</p>
        <div class="ag-usage-windows">
          <UsageProgressBar
            v-if="usageInfo.five_hour && anthropicFiveHourWindowReported"
            :detailed="true"
            :expire-at-reset="true"
            label="5h"
            :utilization="usageInfo.five_hour.utilization"
            :resets-at="usageInfo.five_hour.resets_at"
            :window-stats="usageInfo.five_hour.window_stats"
            :estimated-total-cost="estimateWindowTotalCost(usageInfo.five_hour)"
            color="indigo"
          />
          <!-- 7d Window (OAuth or Setup Token with passive samples) -->
          <UsageProgressBar
            v-if="usageInfo.seven_day"
            :detailed="true"
            :expire-at-reset="true"
            label="7d"
            :utilization="usageInfo.seven_day.utilization"
            :resets-at="usageInfo.seven_day.resets_at"
            :window-stats="usageInfo.seven_day.window_stats"
            :estimated-total-cost="estimateWindowTotalCost(usageInfo.seven_day)"
            color="emerald"
          />
          <!-- 7d Sonnet Window (OAuth only) -->
          <UsageProgressBar
            v-if="usageInfo.seven_day_sonnet"
            :detailed="true"
            :expire-at-reset="true"
            label="7d S"
            :utilization="usageInfo.seven_day_sonnet.utilization"
            :resets-at="usageInfo.seven_day_sonnet.resets_at"
            color="purple"
          />
          <!-- 7d Fable Window (7d_oi) -->
          <UsageProgressBar
            v-if="usageInfo.seven_day_fable"
            :detailed="true"
            :expire-at-reset="true"
            label="7d F"
            :utilization="usageInfo.seven_day_fable.utilization"
            :resets-at="usageInfo.seven_day_fable.resets_at"
            color="amber"
          />
        </div>
        <p v-if="usageInfo.source === 'passive'" class="ag-usage-band">{{ t('admin.accounts.usageWindow.passiveSampled') }}</p>
      </template>
      <!--
        One stable instance for every usage state, so a reset-credit query started
        while usage is still loading survives the usage response. The local query
        button shares its row.
      -->
      <ClaudeResetCreditsCell :account="account" @redeemed="handleClaudeRedeemed">
        <template #pre-actions>
          <button type="button" class="btn btn-secondary" :disabled="activeQueryLoading || loading" :title="t('admin.accounts.usageWindow.refreshHint')" data-testid="usage-active-query" @click="loadActiveUsage">
            <Icon v-if="activeQueryLoading || loading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ t('admin.accounts.usageWindow.activeQuery') }}
          </button>
        </template>
      </ClaudeResetCreditsCell>
    </template>

    <!-- OpenAI OAuth accounts: single source from /usage API -->
    <template v-else-if="showUsageWindows && account.platform === 'openai' && account.type === 'oauth'">
      <p v-if="openAIUsageFailed" class="ag-usage-band" role="alert" data-tone="warn">
        {{ t(hasOpenAIQuotaObservation
          ? 'admin.accounts.usageWindow.quotaRefreshFailedCached'
          : 'admin.accounts.usageWindow.quotaRefreshFailedUnknown') }}
      </p>
      <template v-if="hasOpenAIUsageFallback">
        <div class="ag-usage-windows">
          <UsageProgressBar
            v-if="usageInfo?.five_hour && openAIFiveHourWindowReported"
            :detailed="true"
            label="5h"
            :utilization="usageInfo.five_hour.utilization"
            :utilization-unknown="usageInfo.five_hour.utilization_unknown"
            :resets-at="usageInfo.five_hour.resets_at"
            :window-stats="usageInfo.five_hour.window_stats"
            :show-now-when-idle="true"
            color="indigo"
          />
          <UsageProgressBar
            v-if="usageInfo?.seven_day"
            :detailed="true"
            label="7d"
            :utilization="usageInfo.seven_day.utilization"
            :utilization-unknown="usageInfo.seven_day.utilization_unknown"
            :resets-at="usageInfo.seven_day.resets_at"
            :window-stats="usageInfo.seven_day.window_stats"
            :estimated-total-cost="openAISevenDayEstimatedTotalCost"
            :show-now-when-idle="true"
            color="emerald"
          />
        </div>
        <p v-if="hasOpenAIQuotaObservation" class="ag-usage-band">
          <span>{{ t('admin.accounts.usageWindow.quotaObservedAt') }}</span>
          <time v-if="usageInfo?.updated_at" :datetime="usageInfo.updated_at">{{ formatDateTime(usageInfo.updated_at) }}</time>
          <span v-else>{{ t('admin.accounts.usageWindow.quotaObservationUnknown') }}</span>
        </p>
      </template>
      <p v-else-if="loading" class="ag-usage-band" role="status">{{ t('common.loading') }}</p>
      <!-- Points, reset credits and invitations: each figure stands over what it allows. The local refresh shares the rows. -->
      <OpenAIQuotaResetCell
        :account="account"
        @account-updated="handleQuotaResetAccountUpdated"
        @account-error="emit('account-error', $event)"
      >
        <template #pre-actions>
          <button type="button" class="btn btn-secondary" :disabled="activeQueryLoading || loading" :title="t('admin.accounts.usageWindow.refreshHint')" data-testid="usage-active-query" @click="loadActiveUsage">
            <Icon v-if="activeQueryLoading || loading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ t('admin.accounts.usageWindow.activeQuery') }}
          </button>
        </template>
      </OpenAIQuotaResetCell>
    </template>

    <!-- Antigravity OAuth accounts: fetch usage from API -->
    <template v-else-if="showUsageWindows && account.platform === 'antigravity' && account.type === 'oauth'">
      <!-- 不合格账户警告 -->
      <p v-if="hasIneligibleTiers" class="ag-usage-band" data-tone="warn">{{ t('admin.accounts.ineligibleWarning') }}</p>

      <!-- Forbidden state (403) -->
      <p v-if="isForbidden" class="ag-usage-band" role="alert" data-tone="crit">
        <strong>{{ forbiddenLabel }}</strong>
      </p>
      <!-- Confirmed reauthorization requirement -->
      <p v-else-if="needsReauth" class="ag-usage-band" role="alert" data-tone="crit"><strong>{{ t('admin.accounts.needsReauth') }}</strong></p>
      <!-- Quota fetch status -->
      <p v-else-if="usageInfo?.error" class="ag-usage-band" role="alert" data-tone="warn" :title="usageInfo.error">{{ usageErrorLabel }}</p>
      <p v-else-if="loading" class="ag-usage-band" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="error" class="ag-usage-band" role="alert" data-tone="crit">{{ error }}</p>

      <!-- Real 5-hour and weekly windows per quota group (retrieveUserQuotaSummary) -->
      <div v-else-if="antigravityQuotaGroupBars.length > 0" class="ag-usage-windows">
        <UsageProgressBar
          v-for="bar in antigravityQuotaGroupBars"
          :key="bar.key"
          :label="bar.label"
          :name="bar.name"
          :title="bar.title"
          :utilization="bar.utilization"
          :resets-at="bar.resetsAt"
          :color="bar.color"
        />
      </div>

      <!-- Usage data from API -->
      <div v-else-if="hasAntigravityQuotaFromAPI" class="ag-usage-windows">
        <!-- Gemini 3 Pro -->
        <UsageProgressBar
          v-if="antigravity3ProUsageFromAPI !== null"
          :detailed="true"
          :label="t('admin.accounts.usageWindow.gemini3Pro')"
          name="Gemini 3 Pro"
          :utilization="antigravity3ProUsageFromAPI.utilization"
          precise-percent
          :resets-at="antigravity3ProUsageFromAPI.resetTime"
          color="indigo"
        />
        <!-- Gemini 3 Flash -->
        <UsageProgressBar
          v-if="antigravity3FlashUsageFromAPI !== null"
          :detailed="true"
          :label="t('admin.accounts.usageWindow.gemini3Flash')"
          name="Gemini 3 Flash"
          :utilization="antigravity3FlashUsageFromAPI.utilization"
          precise-percent
          :resets-at="antigravity3FlashUsageFromAPI.resetTime"
          color="emerald"
        />
        <!-- Gemini 3 Image -->
        <UsageProgressBar
          v-if="antigravity3ImageUsageFromAPI !== null"
          :detailed="true"
          :label="t('admin.accounts.usageWindow.gemini3Image')"
          name="Gemini 3.1 Flash Image"
          :utilization="antigravity3ImageUsageFromAPI.utilization"
          precise-percent
          :resets-at="antigravity3ImageUsageFromAPI.resetTime"
          color="purple"
        />
        <!-- Claude -->
        <UsageProgressBar
          v-if="antigravityClaudeUsageFromAPI !== null"
          :detailed="true"
          :label="t('admin.accounts.usageWindow.claude')"
          :utilization="antigravityClaudeUsageFromAPI.utilization"
          precise-percent
          :resets-at="antigravityClaudeUsageFromAPI.resetTime"
          color="amber"
        />
      </div>
      <p v-else-if="!aiCreditsDisplay && !todayStats" class="ag-usage-band">—</p>
      <div v-if="isForbidden && validationURL" class="ag-floor" data-bleed>
        <a class="btn btn-secondary" :href="validationURL" target="_blank" rel="noopener noreferrer">{{ t('admin.accounts.openVerification') }}</a>
        <button type="button" class="btn btn-secondary" @click="copyValidationURL">{{ linkCopied ? t('admin.accounts.linkCopied') : t('admin.accounts.copyLink') }}</button>
      </div>
      <p v-if="aiCreditsDisplay && !antigravityBlocked" class="ag-usage-band">{{ t('admin.accounts.aiCreditsBalance') }} <strong>{{ aiCreditsDisplay }}</strong></p>
      <AccountTodayFigures v-if="todayStats" :stats="todayStats" />

      <!--
        Query the upstream now, bypassing the server's usage cache (force=true), like the Claude
        and OpenAI cells: an account upgraded or reset upstream otherwise shows old figures for
        the cache TTL. Shown in every state, including errors, where a retry matters most.
      -->
      <div v-if="!loading" class="ag-floor" data-bleed>
        <button type="button" class="btn btn-secondary" data-testid="antigravity-active-query" :disabled="activeQueryLoading" @click="loadActiveUsage">
          <Icon v-if="activeQueryLoading" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
          {{ t('admin.accounts.usageWindow.activeQuery') }}
        </button>
      </div>
    </template>

    <!-- Grok OAuth accounts: passive xAI quota headers + local usage -->
    <template v-else-if="showUsageWindows && account.platform === 'grok' && account.type === 'oauth'">
      <p v-if="loading" class="ag-usage-band" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="error" class="ag-usage-band" role="alert" data-tone="crit">{{ error }}</p>
      <p v-else-if="needsReauth" class="ag-usage-band" role="alert" data-tone="crit"><strong>{{ t('admin.accounts.needsReauth') }}</strong></p>
      <p v-else-if="isForbidden" class="ag-usage-band" role="alert" data-tone="crit"><strong>{{ grokForbiddenLabel }}</strong></p>
      <template v-else>
        <template v-if="usageInfo">
          <!-- Free: only rolling 24h soft-gate bar. Paid: 7d + 30d + prepaid money. -->
          <div v-if="grokIsFree ? grokFreeTokenBar : grokWeeklyBillingBar || grokMonthlyBillingBar" class="ag-usage-windows">
            <UsageProgressBar
              v-if="grokIsFree && grokFreeTokenBar"
              :detailed="true"
              label="24h"
              :title="t('admin.accounts.usageWindow.grokFreeQuota24hHint', { limit: formatCompactNumber(grokFreeTokenBar.limit) })"
              :utilization="grokFreeTokenBar.utilization"
              :window-stats="grokFreeQuotaUsage"
              :show-now-when-idle="true"
              color="emerald"
            />
            <UsageProgressBar
              v-if="!grokIsFree && grokWeeklyBillingBar"
              :detailed="true"
              label="7d"
              :utilization="grokWeeklyBillingBar.utilization"
              :resets-at="grokWeeklyBillingBar.resetsAt"
              :window-stats="grokWeeklyBillingBar.windowStats"
              :show-now-when-idle="true"
              color="indigo"
            />
            <UsageProgressBar
              v-if="!grokIsFree && grokMonthlyBillingBar"
              :detailed="true"
              label="30d"
              :utilization="grokMonthlyBillingBar.utilization"
              :resets-at="grokMonthlyBillingBar.resetsAt"
              :window-stats="grokMonthlyBillingBar.windowStats"
              :show-now-when-idle="true"
              color="indigo"
            />
          </div>
          <dl v-if="!grokIsFree && grokPrepaidMoneyLine" class="ag-figures ag-rooms" data-word data-stack :style="{ '--ag-rooms': Number(grokPrepaidMoneyLine.showPrepaid) + Number(grokPrepaidMoneyLine.showUsedLimit) }">
            <div v-if="grokPrepaidMoneyLine.showPrepaid"><dt>{{ t('admin.accounts.usageWindow.grokPrepaid') }}</dt><dd>¥{{ grokPrepaidMoneyLine.prepaid }}</dd></div>
            <div v-if="grokPrepaidMoneyLine.showUsedLimit"><dt>{{ t('admin.accounts.usageWindow.grokUsed') }}</dt><dd>¥{{ grokPrepaidMoneyLine.used }} / ¥{{ grokPrepaidMoneyLine.limit }}</dd></div>
          </dl>
          <p v-if="grokQuotaUnknown" class="ag-usage-band">{{ grokQuotaUnknownLabel }}</p>
          <p v-if="usageInfo.error" class="ag-usage-band" role="alert" data-tone="warn" :title="usageInfo.error">{{ usageErrorLabel }}</p>
          <p v-if="grokRetryAfterLabel" class="ag-usage-band" data-tone="warn">{{ t('admin.accounts.usageWindow.grokRetryAfter', { time: grokRetryAfterLabel }) }}</p>
        </template>
        <p v-else class="ag-usage-band">—</p>
        <GrokQuotaProbeCell :account="account" compact @probed="handleGrokProbed" />
      </template>
    </template>

    <!-- Multi-protocol API-key providers (CN vendors, OpenCode, Command Code):
         coding-plan / subscription quota windows or balance -->
    <template v-else-if="showUsageWindows && isMultiProtocolApiKeyPlatform(account.platform)">
      <!-- 挂在 CN 平台下的 Ollama Cloud 账号（资格由后端下发 eligible）：用量由
           Ollama 用量窗口负责。这类账号不是国产厂商订阅，CN 的额度/余额探测端点由
           base_url 衍生，对 ollama.com 会被后端出站 URL 白名单拒绝，渲染出来只会
           给用户一行探测报错，因此不再渲染 CN 子单元格与占位符。 -->
      <OllamaCloudUsageCell
        v-if="account.ollama_cloud_usage?.eligible"
        :account="account"
        @updated="handleOllamaCloudUsageUpdated"
      />
      <!-- 挂在 CN 平台下的 OpenCode Go 账号（资格由后端下发 eligible）：用量展示与
           刷新由本分支的 OpenCode 用量窗口独占。对 platform=opencode_go：上游 CN
           配额链路原生支持该平台（cnQuotaCellVisible 对它返回 true），但其探测
           端点（base_url + "/usage"，默认 base 即官方 Go 基址）与本 cell 刷新的
           是同一端点、同一份数据，抑制 CN 子单元格是为了避免同源双份探测与重复
           展示。对挂载在 kimi/zhipu/deepseek/minimax 下的账号：CN 的额度/余额
           探测端点由 base_url 衍生，对 opencode.ai 会被后端出站 URL 白名单拒绝，
           渲染出来只会给用户一行探测报错。两种情况都不再渲染 CN 子单元格与
           占位符（调度停调仍由上游 CN 触发各自驱动）。 -->
      <OpenCodeGoUsageCell
        v-else-if="account.opencode_go_usage?.eligible"
        :account="account"
        @updated="handleOpenCodeGoUsageUpdated"
      />
      <template v-else>
        <!-- 子单元格各自按 模式×平台 判定可见；两者都不可见时（智谱 payg 无公开
             余额端点、coding 探测也不适用）才回落到占位说明。 -->
        <p v-if="!cnQuotaCellVisible && !cnBalanceCellVisible" class="ag-usage-band" data-testid="usage-no-endpoint">{{ t('admin.accounts.cnProviders.noBalanceEndpoint') }}</p>
        <CNProviderQuotaCell :account="account" />
        <CNProviderBalanceCell :account="account" />
      </template>
    </template>

    <!-- Gemini platform: show quota + local usage window -->
    <template v-else-if="showUsageWindows && account.platform === 'gemini'">
      <!-- Usage windows, or the unlimited flow -->
      <p v-if="loading && !usageInfo" class="ag-usage-band" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="error" class="ag-usage-band" role="alert" data-tone="crit">{{ error }}</p>
      <template v-else-if="geminiUsageAvailable">
        <div class="ag-usage-windows">
          <UsageProgressBar
            v-for="bar in geminiUsageBars"
            :key="bar.key"
            :detailed="true"
            :label="bar.label"
            :utilization="bar.utilization"
            :resets-at="bar.resetsAt"
            :window-stats="bar.windowStats"
            :color="bar.color"
          />
        </div>
      </template>
      <!-- Sign-in channel and level; its policy waits behind the word. Then what kind of figures these are. -->
      <div v-if="geminiAuthTypeLabel || (geminiUsageAvailable && !error && !(loading && !usageInfo))" class="ag-usage-band">
        <HelpTooltip
          v-if="geminiAuthTypeLabel && showGeminiQuotaPolicy"
          data-testid="gemini-quota-policy"
          :dialog-label="t('admin.accounts.gemini.quotaPolicy.title')"
          trigger="click"
          :spaced="false"
          width-class="w-80"
        >
          <template #trigger><strong class="ag-usage-hint">{{ geminiAuthTypeLabel }}</strong></template>
          <div class="mb-1 font-semibold">{{ t('admin.accounts.gemini.quotaPolicy.title') }}</div>
          <div class="mb-2">{{ t('admin.accounts.gemini.quotaPolicy.note') }}</div>
          <strong>{{ geminiQuotaPolicyChannel }}</strong>
          <p class="mt-1">{{ geminiQuotaPolicyLimits }}</p>
          <a :href="geminiQuotaPolicyDocsUrl" target="_blank" rel="noopener noreferrer" class="mt-2 inline-flex items-center gap-1 underline">
            {{ t('admin.accounts.gemini.quotaPolicy.columns.docs') }}
            <Icon name="externalLink" size="compact" aria-hidden="true" />
          </a>
        </HelpTooltip>
        <strong v-else-if="geminiAuthTypeLabel">{{ geminiAuthTypeLabel }}</strong>
        <!-- AI Studio Client OAuth: unlimited flow (no usage tracking) -->
        <span v-if="geminiAuthTypeLabel && geminiUnlimited">{{ t('admin.accounts.gemini.rateLimit.unlimited') }}</span>
        <span v-if="geminiUsageAvailable && !error && !(loading && !usageInfo)">{{ t('admin.accounts.gemini.quotaPolicy.simulatedNote') || 'Simulated quota' }}</span>
      </div>
      <!-- Vertex 设置了配额上限：显示配额进度条 -->
      <div v-if="isGeminiVertex && hasApiKeyQuota" class="ag-usage-windows">
        <UsageProgressBar v-if="quotaDailyBar" label="1d" :utilization="quotaDailyBar.utilization" :resets-at="quotaDailyBar.resetsAt" color="indigo" />
        <UsageProgressBar v-if="quotaWeeklyBar" label="7d" :utilization="quotaWeeklyBar.utilization" :resets-at="quotaWeeklyBar.resetsAt" color="emerald" />
        <UsageProgressBar v-if="quotaTotalBar" label="total" :utilization="quotaTotalBar.utilization" color="purple" />
      </div>
      <AccountTodayFigures v-if="showGeminiTodayStats && todayStats" :stats="todayStats" />
    </template>

    <!-- Gemini API Key accounts: show quota info -->
    <AccountQuotaInfo v-else-if="!showUsageWindows && account.platform === 'gemini' && !isGeminiThirdPartyApiKey" :account="account" />

    <!-- Key/Bedrock accounts: our own quotas and today's traffic. Ollama Cloud and OpenCode Go put their usage above and
         their button, the panel's floor, under them.
         按 state 存在与否挂载（不再要求 eligible）：ollama_cloud 本体平台不合格时后端也下发 state（带 eligible_reason），
         cell 负责展示可解释提示；legacy 宿主平台仍是仅 eligible 下发，行为不变。Ollama 与 OpenCode 用量身份互斥（基址 host 不同）。 -->
    <component :is="providerCell" v-else-if="!showUsageWindows" class="ag-usage-stack" v-bind="providerUsage ? { account } : {}" @updated="handleProviderUsageUpdated">
      <!-- API Key accounts with quota limits -->
      <div v-if="hasApiKeyQuota" class="ag-usage-windows">
        <UsageProgressBar v-if="quotaDailyBar" :detailed="true" label="1d" :utilization="quotaDailyBar.utilization" :resets-at="quotaDailyBar.resetsAt" color="indigo" />
        <UsageProgressBar v-if="quotaWeeklyBar" :detailed="true" label="7d" :utilization="quotaWeeklyBar.utilization" :resets-at="quotaWeeklyBar.resetsAt" color="emerald" />
        <UsageProgressBar v-if="quotaTotalBar" :detailed="true" label="total" :utilization="quotaTotalBar.utilization" color="purple" />
      </div>
      <AccountTodayFigures v-if="todayStats" :stats="todayStats" />
      <p v-else-if="todayStatsLoading" class="ag-usage-band" role="status">{{ t('common.loading') }}</p>
      <!-- No data at all -->
      <p v-else-if="!hasApiKeyQuota && !providerUsage" class="ag-usage-band">—</p>
    </component>

    <!-- Other accounts: no usage window -->
    <p v-else class="ag-usage-band">—</p>
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { cnyNumber, groupReading } from '@/utils/currency'

import { ref, computed, inject, onMounted, onBeforeUnmount, onUnmounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api/admin'
import type { Account, AccountUsageInfo, GeminiCredentials, WindowStats } from '@/types'
import { buildAccountUsageRefreshKey } from '@/utils/accountUsageRefresh'
import { enqueueUsageRequest } from '@/utils/usageLoadQueue'
import { formatCompactNumber, formatDateTime } from '@/utils/format'
import { isOfficialGeminiBaseUrl } from '@/utils/geminiExplicitCache'
import { supportsAccountQuota } from '@/utils/accountQuota'
import UsageProgressBar from './UsageProgressBar.vue'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import AccountQuotaInfo from './AccountQuotaInfo.vue'
import AccountTodayFigures from './AccountTodayFigures.vue'
import { accountUsageAnchorKey, useUsageNote, type UsageNote } from './usageSummary'
import ClaudeResetCreditsCell from './ClaudeResetCreditsCell.vue'
import type { ClaudeResetOutcome } from '@/api/admin/claudeResetCredits'
import OpenAIQuotaResetCell from './OpenAIQuotaResetCell.vue'
import GrokQuotaProbeCell from './GrokQuotaProbeCell.vue'
import CNProviderQuotaCell from './CNProviderQuotaCell.vue'
import CNProviderBalanceCell from './CNProviderBalanceCell.vue'
import OllamaCloudUsageCell from './OllamaCloudUsageCell.vue'
import {
  cnQuotaCellVisible as cnQuotaCellVisibleFn,
  cnBalanceCellVisible as cnBalanceCellVisibleFn,
  isMultiProtocolApiKeyPlatform
} from './credentialsBuilder'
import OpenCodeGoUsageCell from './OpenCodeGoUsageCell.vue'

// Module-level cache shared across all AccountUsageCell instances
const _usageCache = new Map<number, { data: AccountUsageInfo; ts: number; refreshKey: string }>()
const USAGE_CACHE_TTL = 5 * 60 * 1000 // 5 minutes

const props = withDefaults(
  defineProps<{
    account: Account
    todayStats?: WindowStats | null
    todayStatsLoading?: boolean
    manualRefreshToken?: number
    batchedUsage?: AccountUsageInfo | null
    batchedUsageError?: string | null
    batchedUsageLoading?: boolean
    requestBatchedUsage?: ((account: Account, options?: { force?: boolean }) => void) | null
  }>(),
  {
    todayStats: null,
    todayStatsLoading: false,
    manualRefreshToken: 0,
    batchedUsage: null,
    batchedUsageError: null,
    batchedUsageLoading: false,
    requestBatchedUsage: null
  }
)

const emit = defineEmits<{
  'account-updated': [account: Account]
  'account-error': [failure: { id: number; message: string }]
  'usage-loaded': [usage: AccountUsageInfo]
}>()

const { t } = useI18n()
const desktopViewportQuery = '(min-width: 768px)'

const unmounted = ref(false)
onBeforeUnmount(() => { unmounted.value = true })

const loading = ref(false)
const activeQueryLoading = ref(false)
const error = ref<string | null>(null)
const usageInfo = ref<AccountUsageInfo | null>(null)
watch(usageInfo, (usage) => {
  if (usage) emit('usage-loaded', usage)
})
const rootRef = ref<HTMLElement | null>(null)
// In the accounts list these details are folded away; what scrolls into view is the row's reading.
const anchorRef = inject(accountUsageAnchorKey, null)
const isDesktopViewport = ref(
  typeof window === 'undefined' ? true : window.matchMedia(desktopViewportQuery).matches
)
const hasEnteredViewport = ref(false)
const pendingAutoLoad = ref(false)
const pendingAutoLoadSource = ref<'passive' | 'active' | undefined>(undefined)

let desktopViewportMediaQuery: MediaQueryList | null = null
let desktopViewportListener: ((event: MediaQueryListEvent) => void) | null = null
let visibilityObserver: IntersectionObserver | null = null

// Gemini 第三方上游 API Key：没有 AI Studio 等级与本地模拟配额
const isGeminiThirdPartyApiKey = computed(() => {
  if (props.account.platform !== 'gemini' || props.account.type !== 'apikey') return false
  const creds = props.account.credentials as GeminiCredentials | undefined
  return !isOfficialGeminiBaseUrl(creds?.base_url)
})

const isGeminiVertex = computed(() => {
  return props.account.platform === 'gemini' && props.account.type === 'service_account'
})

// Show usage windows for OAuth and Setup Token accounts
const showUsageWindows = computed(() => {
  // Gemini: we can always compute local usage windows from DB logs (simulated quotas).
  // 第三方上游 API Key 没有模拟配额，按普通 Key 账号展示今日统计与额度进度条。
  if (props.account.platform === 'gemini') return !isGeminiThirdPartyApiKey.value
  // Ollama Cloud（apikey）：不进本根分支——由下方 apikey 根分支渲染
  // OllamaCloudUsageCell（数据随账号 payload 下发 + 专用刷新端点，还带
  // today-stats 行）。eligibility 由后端下发的 ollama_cloud_usage.eligible 决定。
  if (props.account.platform === 'ollama_cloud' && props.account.type === 'apikey') return false
  // 多协议 API Key 供应商：apikey 账号也有滚动用量窗口（coding plan / 订阅）或余额，
  // 由 CNProviderQuotaCell / CNProviderBalanceCell 自行探测与展示。
  if (isMultiProtocolApiKeyPlatform(props.account.platform)) {
    return true
  }
  return props.account.type === 'oauth' || props.account.type === 'setup-token'
})

const shouldFetchUsage = computed(() => {
  if (props.account.platform === 'anthropic') {
    return props.account.type === 'oauth' || props.account.type === 'setup-token'
  }
  if (props.account.platform === 'gemini') {
    return !isGeminiThirdPartyApiKey.value && !isGeminiVertex.value
  }
  if (props.account.platform === 'antigravity') {
    return props.account.type === 'oauth'
  }
  if (props.account.platform === 'grok') {
    return props.account.type === 'oauth'
  }
  if (props.account.platform === 'openai') {
    return props.account.type === 'oauth'
  }
  // ollama_cloud 与 CN 平台同构：/usage API 对 apikey 账号一律拒绝（后端只
  // 支持 oauth/setup-token 查询）；Ollama Cloud 用量数据随账号 payload 下发、
  // 由 OllamaCloudUsageCell 专用刷新端点更新——不拉取通用 /usage。
  return false
})

// CN 供应商子单元格可见性（与 CNProviderQuotaCell / CNProviderBalanceCell 共用
// credentialsBuilder 的单一实现）：都不可见时显示 `-` 占位符。
const cnQuotaCellVisible = computed(() => cnQuotaCellVisibleFn(props.account))
const cnBalanceCellVisible = computed(() => cnBalanceCellVisibleFn(props.account))

const isBatchManaged = computed(() => typeof props.requestBatchedUsage === 'function')

// Vertex 没有本地模拟配额，用量窗口展示今日统计
const showGeminiTodayStats = computed(() => {
  return isGeminiVertex.value
})

const geminiUsageAvailable = computed(() => {
  return (
    !!usageInfo.value?.gemini_shared_daily ||
    !!usageInfo.value?.gemini_pro_daily ||
    !!usageInfo.value?.gemini_flash_daily ||
    !!usageInfo.value?.gemini_shared_minute ||
    !!usageInfo.value?.gemini_pro_minute ||
    !!usageInfo.value?.gemini_flash_minute
  )
})

const hasOpenAIUsageFallback = computed(() => {
  if (props.account.platform !== 'openai' || props.account.type !== 'oauth') return false
  return !!(usageInfo.value?.five_hour && openAIFiveHourWindowReported.value) || !!usageInfo.value?.seven_day
})

// Plans with only a weekly limit report a zero-length 5h window; its bar would read 0% forever.
const openAIFiveHourWindowReported = computed(() => props.account.extra?.codex_5h_window_minutes !== 0)

// The Claude API synthesizes { utilization: 0, resets_at: null } when no
// session window is reported (or the old window has expired). Local request
// statistics alone do not establish a provider quota. Keep genuine zero usage
// when its window is reported; do not special-case account names or plans.
const anthropicFiveHourWindowReported = computed(() => {
  const window = usageInfo.value?.five_hour
  return !!window && Number.isFinite(window.utilization) && window.utilization >= 0 && (
    window.utilization > 0 ||
    (!!window.resets_at && Number.isFinite(Date.parse(window.resets_at)))
  )
})

const hasOpenAIQuotaObservation = computed(() => {
  const windows = [openAIFiveHourWindowReported.value ? usageInfo.value?.five_hour : null, usageInfo.value?.seven_day]
  return windows.some(window => window && !window.utilization_unknown)
})

function estimateWindowTotalCost(window?: AccountUsageInfo['seven_day']) {
  const utilization = window?.utilization
  const currentCost = window?.window_stats?.cost
  if (
    window?.utilization_unknown ||
    typeof utilization !== 'number' ||
    typeof currentCost !== 'number' ||
    !Number.isFinite(utilization) ||
    !Number.isFinite(currentCost) ||
    utilization <= 0 ||
    currentCost <= 0
  ) {
    return null
  }

  const estimate = (currentCost * 100) / utilization
  return Number.isFinite(estimate) && estimate > 0 ? estimate : null
}

const openAISevenDayEstimatedTotalCost = computed(() =>
  estimateWindowTotalCost(usageInfo.value?.seven_day)
)

const usageRefreshKey = computed(() => buildAccountUsageRefreshKey(props.account))

const shouldAutoLoadUsageOnMount = computed(() => {
  return shouldFetchUsage.value
})

const shouldLazyLoadOnMobile = computed(() => {
  return shouldFetchUsage.value && !isDesktopViewport.value
})

// Antigravity quota types (用于 API 返回的数据)
interface AntigravityUsageResult {
  utilization: number
  resetTime: string | null
}

// ===== Antigravity quota groups (usageInfo.antigravity_quota_groups) =====
// The summary reports each group's real 5-hour and weekly window. When present it replaces the
// per-model bars below, which show only whichever window is tighter for each model.
const antigravityQuotaGroupBars = computed(() => {
  const groups = usageInfo.value?.antigravity_quota_groups
  if (!groups || groups.length === 0) return []
  const bars: Array<{
    key: string
    label: string
    name: string
    title: string
    utilization: number
    resetsAt: string | null
    color: 'indigo' | 'emerald' | 'purple' | 'amber'
  }> = []
  for (const group of groups) {
    // 'gemini' = Gemini models, 'gemini-argon-wtu' = the separate Argon quota of Pro plans,
    // '3p' (or anything else) = Antigravity's Claude and GPT models.
    const family = group.key === 'gemini' ? 'Gemini' : group.key.startsWith('gemini-argon') ? 'Argon' : 'Other'
    for (const window of group.windows || []) {
      const weekly = window.window === 'weekly'
      const labelKey = `admin.accounts.usageWindow.antigravity${family}${weekly ? 'Weekly' : '5h'}`
      const color: 'indigo' | 'emerald' | 'purple' | 'amber' =
        family === 'Gemini' ? (weekly ? 'indigo' : 'emerald') : family === 'Argon' ? 'indigo' : weekly ? 'purple' : 'amber'
      bars.push({
        key: `${group.key}-${window.window}`,
        label: t(labelKey),
        name: `${group.name || family} · ${t(`admin.accounts.usageWindow.${weekly ? 'sevenDays' : 'fiveHours'}`).replace(/ /g, '\u00a0')}`,
        title: group.name,
        utilization: Math.round(window.utilization ?? 0),
        resetsAt: window.resets_at ?? null,
        color
      })
    }
  }
  return bars
})

// ===== Antigravity quota from API (usageInfo.antigravity_quota) =====

// 检查是否有从 API 获取的配额数据
const hasAntigravityQuotaFromAPI = computed(() => {
  return usageInfo.value?.antigravity_quota && Object.keys(usageInfo.value.antigravity_quota).length > 0
})

// 从 API 配额数据中获取使用率（多模型取最高使用率）
const getAntigravityUsageFromAPI = (
  modelNames: string[]
): AntigravityUsageResult | null => {
  const quota = usageInfo.value?.antigravity_quota
  if (!quota) return null

  let maxUtilization = 0
  let earliestReset: string | null = null

  for (const model of modelNames) {
    const modelQuota = quota[model]
    if (!modelQuota) continue

    if (modelQuota.utilization > maxUtilization) {
      maxUtilization = modelQuota.utilization
    }
    if (modelQuota.reset_time) {
      if (!earliestReset || modelQuota.reset_time < earliestReset) {
        earliestReset = modelQuota.reset_time
      }
    }
  }

  // 如果没有找到任何匹配的模型
  if (maxUtilization === 0 && earliestReset === null) {
    const hasAnyData = modelNames.some((m) => quota[m])
    if (!hasAnyData) return null
  }

  return {
    utilization: maxUtilization,
    resetTime: earliestReset
  }
}

// Gemini 3 Pro from API
const antigravity3ProUsageFromAPI = computed(() =>
  getAntigravityUsageFromAPI(['gemini-3-pro-low', 'gemini-3-pro-high', 'gemini-3-pro-preview'])
)

// Gemini 3 Flash from API
const antigravity3FlashUsageFromAPI = computed(() => getAntigravityUsageFromAPI(['gemini-3-flash']))

// Gemini Image from API
const antigravity3ImageUsageFromAPI = computed(() =>
  getAntigravityUsageFromAPI(['gemini-2.5-flash-image', 'gemini-3.1-flash-image', 'gemini-3-pro-image'])
)

// Claude from API (all Claude model variants)
const antigravityClaudeUsageFromAPI = computed(() =>
  getAntigravityUsageFromAPI([
    'claude-fable-5-1',
    'claude-fable-5',
    'claude-sonnet-4-5', 'claude-opus-4-5-thinking',
    'claude-sonnet-4-6', 'claude-opus-4-6', 'claude-opus-4-6-thinking',
    'claude-opus-4-7', 'claude-opus-4-8',
  ])
)

const aiCreditsDisplay = computed(() => {
  const credits = usageInfo.value?.ai_credits
  if (!credits || credits.length === 0) return null
  const total = credits.reduce((sum, credit) => sum + (credit.amount ?? 0), 0)
  if (total <= 0) return null
  return total.toFixed(0)
})

// Gemini 账户类型（从 credentials 中提取）
const geminiTier = computed(() => {
  if (props.account.platform !== 'gemini') return null
  const creds = props.account.credentials as GeminiCredentials | undefined
  return creds?.tier_id || null
})

const geminiOAuthType = computed(() => {
  if (props.account.platform !== 'gemini') return null
  const creds = props.account.credentials as GeminiCredentials | undefined
  return (creds?.oauth_type || '').trim() || null
})

const showGeminiQuotaPolicy = computed(() => {
  return !isGeminiVertex.value
})

// Gemini 是否为 Code Assist OAuth
const isGeminiCodeAssist = computed(() => {
  if (props.account.platform !== 'gemini') return false
  const creds = props.account.credentials as GeminiCredentials | undefined
  return creds?.oauth_type === 'code_assist' || (!creds?.oauth_type && !!creds?.project_id)
})

const geminiChannelShort = computed((): 'ai studio' | 'vertex' | 'gcp' | 'google one' | 'client' | null => {
  if (props.account.platform !== 'gemini') return null

  if (isGeminiVertex.value) return 'vertex'
  // API Key accounts are AI Studio.
  if (props.account.type === 'apikey') return 'ai studio'

  if (geminiOAuthType.value === 'google_one') return 'google one'
  if (isGeminiCodeAssist.value) return 'gcp'
  if (geminiOAuthType.value === 'ai_studio') return 'client'

  // Fallback (unknown legacy data): treat as AI Studio.
  return 'ai studio'
})

const geminiUserLevel = computed((): string | null => {
  if (props.account.platform !== 'gemini') return null
  if (isGeminiVertex.value) return null

  const tier = (geminiTier.value || '').toString().trim()
  const tierLower = tier.toLowerCase()
  const tierUpper = tier.toUpperCase()

  // Google One: free / pro / ultra
  if (geminiOAuthType.value === 'google_one') {
    if (tierLower === 'google_one_free') return 'free'
    if (tierLower === 'google_ai_pro') return 'pro'
    if (tierLower === 'google_ai_ultra') return 'ultra'

    // Backward compatibility (legacy tier markers)
    if (tierUpper === 'AI_PREMIUM' || tierUpper === 'GOOGLE_ONE_STANDARD') return 'pro'
    if (tierUpper === 'GOOGLE_ONE_UNLIMITED') return 'ultra'
    if (tierUpper === 'FREE' || tierUpper === 'GOOGLE_ONE_BASIC' || tierUpper === 'GOOGLE_ONE_UNKNOWN' || tierUpper === '') return 'free'

    return null
  }

  // GCP Code Assist: standard / enterprise
  if (isGeminiCodeAssist.value) {
    if (tierLower === 'gcp_enterprise') return 'enterprise'
    if (tierLower === 'gcp_standard') return 'standard'

    // Backward compatibility
    if (tierUpper.includes('ULTRA') || tierUpper.includes('ENTERPRISE')) return 'enterprise'
    return 'standard'
  }

  // AI Studio (API Key) and Client OAuth: free / paid
  if (props.account.type === 'apikey' || geminiOAuthType.value === 'ai_studio') {
    if (tierLower === 'aistudio_paid') return 'paid'
    if (tierLower === 'aistudio_free') return 'free'

    // Backward compatibility
    if (tierUpper.includes('PAID') || tierUpper.includes('PAYG') || tierUpper.includes('PAY')) return 'paid'
    if (tierUpper.includes('FREE')) return 'free'
    if (props.account.type === 'apikey') return 'free'
    return null
  }

  return null
})

// Gemini 认证类型（按要求：授权方式简称 + 用户等级）
const geminiAuthTypeLabel = computed(() => {
  if (props.account.platform !== 'gemini') return null
  if (!geminiChannelShort.value) return null
  const names = { 'ai studio': 'AI Studio', vertex: 'Vertex', gcp: 'GCP', 'google one': 'Google One', client: 'Client' }
  const level = geminiUserLevel.value
  return [names[geminiChannelShort.value], level && level[0].toUpperCase() + level.slice(1)].filter(Boolean).join(' ')
})

// Gemini 配额政策信息
const geminiQuotaPolicyChannel = computed(() => {
  if (geminiOAuthType.value === 'google_one') {
    return t('admin.accounts.gemini.quotaPolicy.rows.googleOne.channel')
  }
  if (isGeminiCodeAssist.value) {
    return t('admin.accounts.gemini.quotaPolicy.rows.gcp.channel')
  }
  return t('admin.accounts.gemini.quotaPolicy.rows.aiStudio.channel')
})

const geminiQuotaPolicyLimits = computed(() => {
  const tierLower = (geminiTier.value || '').toString().trim().toLowerCase()

  if (geminiOAuthType.value === 'google_one') {
    if (tierLower === 'google_ai_ultra' || geminiUserLevel.value === 'ultra') {
      return t('admin.accounts.gemini.quotaPolicy.rows.googleOne.limitsUltra')
    }
    if (tierLower === 'google_ai_pro' || geminiUserLevel.value === 'pro') {
      return t('admin.accounts.gemini.quotaPolicy.rows.googleOne.limitsPro')
    }
    return t('admin.accounts.gemini.quotaPolicy.rows.googleOne.limitsFree')
  }

  if (isGeminiCodeAssist.value) {
    if (tierLower === 'gcp_enterprise' || geminiUserLevel.value === 'enterprise') {
      return t('admin.accounts.gemini.quotaPolicy.rows.gcp.limitsEnterprise')
    }
    return t('admin.accounts.gemini.quotaPolicy.rows.gcp.limitsStandard')
  }

  // AI Studio (API Key / custom OAuth)
  if (tierLower === 'aistudio_paid' || geminiUserLevel.value === 'paid') {
    return t('admin.accounts.gemini.quotaPolicy.rows.aiStudio.limitsPaid')
  }
  return t('admin.accounts.gemini.quotaPolicy.rows.aiStudio.limitsFree')
})

const geminiQuotaPolicyDocsUrl = computed(() => {
  if (geminiOAuthType.value === 'google_one' || isGeminiCodeAssist.value) {
    return 'https://developers.google.com/gemini-code-assist/resources/quotas'
  }
  return 'https://ai.google.dev/pricing'
})

const geminiUsesSharedDaily = computed(() => {
  if (props.account.platform !== 'gemini') return false
  // Per requirement: Google One & GCP are shared RPD pools (no per-model breakdown).
  return (
    !!usageInfo.value?.gemini_shared_daily ||
    !!usageInfo.value?.gemini_shared_minute ||
    geminiOAuthType.value === 'google_one' ||
    isGeminiCodeAssist.value
  )
})

const geminiUsageBars = computed(() => {
  if (props.account.platform !== 'gemini') return []
  if (!usageInfo.value) return []

  const bars: Array<{
    key: string
    label: string
    utilization: number
    resetsAt: string | null
    windowStats?: WindowStats | null
    color: 'indigo' | 'emerald'
  }> = []

  if (geminiUsesSharedDaily.value) {
    const sharedDaily = usageInfo.value.gemini_shared_daily
    if (sharedDaily) {
      bars.push({
        key: 'shared_daily',
        label: '1d',
        utilization: sharedDaily.utilization,
        resetsAt: sharedDaily.resets_at,
        windowStats: sharedDaily.window_stats,
        color: 'indigo'
      })
    }
    return bars
  }

  const pro = usageInfo.value.gemini_pro_daily
  if (pro) {
    bars.push({
      key: 'pro_daily',
      label: 'pro',
      utilization: pro.utilization,
      resetsAt: pro.resets_at,
      windowStats: pro.window_stats,
      color: 'indigo'
      })
  }

  const flash = usageInfo.value.gemini_flash_daily
  if (flash) {
    bars.push({
      key: 'flash_daily',
      label: 'flash',
      utilization: flash.utilization,
      resetsAt: flash.resets_at,
      windowStats: flash.window_stats,
      color: 'emerald'
    })
  }

  return bars
})

interface GrokQuotaBarInfo {
  utilization: number
  resetsAt: string | null
  windowStats?: WindowStats | null
}

const grokBilling = computed(() => usageInfo.value?.grok_billing || null)
const grokLocalUsage7d = computed(() => (
  usageInfo.value?.grok_local_usage_7d || usageInfo.value?.seven_day?.window_stats || null
))
const grokLocalUsageMonthly = computed(() => (
  usageInfo.value?.grok_local_usage_monthly || usageInfo.value?.thirty_day?.window_stats || null
))
const grokWeeklyBillingBar = computed((): GrokQuotaBarInfo | null => {
  const billing = grokBilling.value
  if (billing?.period_type?.toLowerCase() !== 'weekly' || billing.usage_percent == null) {
    return null
  }
  return {
    utilization: Math.min(100, Math.max(0, billing.usage_percent)),
    resetsAt: billing.period_end || null,
    windowStats: grokLocalUsage7d.value
  }
})
// Monthly used/limit % from billing probe (used_percent or derived from cents).
const grokMonthlyBillingBar = computed((): GrokQuotaBarInfo | null => {
  const billing = grokBilling.value
  if (!billing) return null
  let utilization: number | null = null
  if (billing.used_percent != null && Number.isFinite(billing.used_percent)) {
    utilization = billing.used_percent
  } else if (
    billing.monthly_limit_cents != null &&
    billing.monthly_limit_cents > 0 &&
    billing.used_cents != null
  ) {
    utilization = (billing.used_cents / billing.monthly_limit_cents) * 100
  }
  if (utilization == null) return null
  // Avoid duplicating the weekly bar when period_type is weekly-only without monthly.
  if (billing.period_type?.toLowerCase() === 'weekly' && billing.monthly_limit_cents == null) {
    return null
  }
  return {
    utilization: Math.min(100, Math.max(0, utilization)),
    resetsAt: billing.billing_period_end || billing.period_end || null,
    windowStats: grokLocalUsageMonthly.value
  }
})
const formatGrokMoney = (value?: number | null) => groupReading(cnyNumber(value, 2))
// Prepaid chip only when there is a positive prepaid balance.
// Used/limit only when monthly limit is a positive number (0 means unlimited / unset).
const grokPrepaidMoneyLine = computed(() => {
  const billing = grokBilling.value
  if (!billing) return null
  const prepaid = billing.prepaid_balance
  const showPrepaid = prepaid != null && Number.isFinite(prepaid) && prepaid > 0
  const limitRaw =
    billing.monthly_limit != null
      ? billing.monthly_limit
      : billing.monthly_limit_cents != null
        ? billing.monthly_limit_cents / 100
        : null
  const showUsedLimit = limitRaw != null && Number.isFinite(limitRaw) && limitRaw > 0
  if (!showPrepaid && !showUsedLimit) return null
  const used =
    billing.monthly_used != null
      ? billing.monthly_used
      : billing.used_cents != null
        ? billing.used_cents / 100
        : 0
  return {
    showPrepaid,
    showUsedLimit,
    prepaid: showPrepaid ? formatGrokMoney(prepaid) : null,
    used: showUsedLimit ? formatGrokMoney(used) : null,
    limit: showUsedLimit ? formatGrokMoney(limitRaw) : null
  }
})
const grokPlanLabelIsFree = (value: string) => value.includes('free') || value.includes('basic')
const grokPlanLabelIsPaid = (value: string) => {
  return value !== '' && !grokPlanLabelIsFree(value) && !value.includes('unknown')
}
const grokIsFree = computed(() => {
  if (props.account.platform !== 'grok' || props.account.type !== 'oauth') return false
  const billing = grokBilling.value
  const plan = (billing?.plan || '').trim().toLowerCase()
  const tier = (usageInfo.value?.subscription_tier || '').trim().toLowerCase()
  const entitlement = (usageInfo.value?.grok_entitlement_status || '').toLowerCase()
  if (grokPlanLabelIsFree(tier)) return true
  if (grokPlanLabelIsPaid(tier)) return false
  if (
    billing?.usage_percent != null ||
    billing?.used_percent != null ||
    (billing?.monthly_limit_cents != null && billing.monthly_limit_cents > 0)
  ) return false
  if (grokPlanLabelIsPaid(plan)) return false
  if (
    grokPlanLabelIsFree(plan) ||
    grokPlanLabelIsFree(entitlement)
  ) return true
  return billing != null
})
const grokFreeQuotaUsage = computed(() => usageInfo.value?.grok_local_usage_24h || null)
const grokFreeTokenBar = computed(() => {
  if (!grokIsFree.value || !grokFreeQuotaUsage.value) return null
  const limit = usageInfo.value?.grok_free_token_limit
  if (typeof limit !== 'number' || limit <= 0) return null
  const used = Math.max(0, grokFreeQuotaUsage.value.tokens || 0)
  return { utilization: Math.min(100, (used / limit) * 100), limit }
})
const grokQuotaUnknown = computed(() => {
  if (props.account.platform !== 'grok') return false
  if (grokIsFree.value) {
    return !grokFreeTokenBar.value
  }
  if (grokWeeklyBillingBar.value || grokMonthlyBillingBar.value || grokPrepaidMoneyLine.value) {
    return false
  }
  return usageInfo.value?.grok_quota_snapshot_state !== 'observed'
})
const grokQuotaUnknownLabel = computed(() => {
  return usageInfo.value?.grok_quota_snapshot_state === 'no_headers'
    ? t('admin.accounts.usageWindow.grokNoHeaders')
    : t('admin.accounts.usageWindow.grokUnknown')
})
const grokRetryAfterLabel = computed(() => {
  const seconds = usageInfo.value?.grok_retry_after_seconds
  if (seconds == null || seconds <= 0) return null
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.ceil(seconds / 60)
  return `${minutes}m`
})

// 检测账户是否有不合格状态（ineligibleTiers）
const hasIneligibleTiers = computed(() => {
  const extra = props.account.extra as Record<string, unknown> | undefined
  if (!extra) return false

  const loadCodeAssist = extra.load_code_assist as Record<string, unknown> | undefined
  if (!loadCodeAssist) return false

  const ineligibleTiers = loadCodeAssist.ineligibleTiers as unknown[] | undefined
  return Array.isArray(ineligibleTiers) && ineligibleTiers.length > 0
})

// Antigravity 403 forbidden 状态
const isForbidden = computed(() => !!usageInfo.value?.is_forbidden)
const forbiddenType = computed(() => usageInfo.value?.forbidden_type || 'forbidden')
const validationURL = computed(() => usageInfo.value?.validation_url || '')

// 已确认需要重新授权
const needsReauth = computed(() => !!usageInfo.value?.needs_reauth)

// 配额查询错误标签
const usageErrorLabel = computed(() => {
  const code = usageInfo.value?.error_code
  if (code === 'access_token_expired') return t('admin.accounts.accessTokenExpired')
  if (code === 'unauthenticated') return t('admin.accounts.usageAuthenticationFailed')
  if (code === 'rate_limited') return t('admin.accounts.rateLimited')
  return t('admin.accounts.usageError')
})

const forbiddenLabel = computed(() => {
  switch (forbiddenType.value) {
    case 'validation':
      return t('admin.accounts.forbiddenValidation')
    case 'violation':
      return t('admin.accounts.forbiddenViolation')
    default:
      return t('admin.accounts.forbidden')
  }
})

const linkCopied = ref(false)
const copyValidationURL = async () => {
  if (!validationURL.value) return
  try {
    await navigator.clipboard.writeText(validationURL.value)
    linkCopied.value = true
    setTimeout(() => { linkCopied.value = false }, 2000)
  } catch {
    // fallback: ignore
  }
}

const isAnthropicOAuthOrSetupToken = computed(() => {
  return props.account.platform === 'anthropic' && (props.account.type === 'oauth' || props.account.type === 'setup-token')
})

const requestParentBatchUsage = (options?: { force?: boolean }) => {
  if (!isBatchManaged.value || !shouldFetchUsage.value) return
  props.requestBatchedUsage?.(props.account, options)
}

const syncManagedUsageState = () => {
  if (!isBatchManaged.value) return
  usageInfo.value = props.batchedUsage ?? null
  error.value = props.batchedUsageError ?? null
  loading.value = props.batchedUsageLoading === true
}

const loadUsage = async (options?: { source?: 'passive' | 'active'; bypassCache?: boolean }) => {
  if (!shouldFetchUsage.value) return
  if (isBatchManaged.value) {
    requestParentBatchUsage({ force: options?.bypassCache === true })
    return
  }

  // Check cache
  if (!options?.bypassCache) {
    const cached = _usageCache.get(props.account.id)
    if (cached && cached.refreshKey === usageRefreshKey.value && Date.now() - cached.ts < USAGE_CACHE_TTL) {
      usageInfo.value = cached.data
      loading.value = false
      return
    }
  }

  loading.value = true
  error.value = null
  const refreshKey = usageRefreshKey.value

  try {
		const fetchFn = () => options?.source
			? adminAPI.accounts.getUsage(props.account.id, options.source, options.bypassCache === true)
			: adminAPI.accounts.getUsage(props.account.id)
    const result = await enqueueUsageRequest(props.account, fetchFn)
    if (!unmounted.value) {
      usageInfo.value = result
      _usageCache.set(props.account.id, { data: result, ts: Date.now(), refreshKey })
    }
  } catch (e: any) {
    if (!unmounted.value) {
      error.value = t('common.error')
      console.error('Failed to load usage:', e)
    }
  } finally {
    if (!unmounted.value) loading.value = false
  }
}

const flushPendingAutoLoad = () => {
  if (!pendingAutoLoad.value) return
  const source = pendingAutoLoadSource.value
  pendingAutoLoad.value = false
  pendingAutoLoadSource.value = undefined
  loadUsage({ source }).catch((e) => {
    console.error('Failed to load deferred usage:', e)
  })
}

const requestAutoLoad = (source?: 'passive' | 'active') => {
  if (!shouldFetchUsage.value) return
  if (shouldLazyLoadOnMobile.value && !hasEnteredViewport.value) {
    pendingAutoLoad.value = true
    pendingAutoLoadSource.value = source
    return
  }
  loadUsage({ source }).catch((e) => {
    console.error('Failed to auto load usage:', e)
  })
}

const detachVisibilityObserver = () => {
  visibilityObserver?.disconnect()
  visibilityObserver = null
}

const attachVisibilityObserver = () => {
  detachVisibilityObserver()
  if (!shouldLazyLoadOnMobile.value || hasEnteredViewport.value) return
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    hasEnteredViewport.value = true
    flushPendingAutoLoad()
    return
  }
  const target = anchorRef?.value ?? rootRef.value
  if (!target) return

  visibilityObserver = new IntersectionObserver((entries) => {
    if (!entries.some((entry) => entry.isIntersecting)) return
    hasEnteredViewport.value = true
    detachVisibilityObserver()
    flushPendingAutoLoad()
  }, {
    root: null,
    rootMargin: '200px 0px',
    threshold: 0.01
  })
  visibilityObserver.observe(target)
}

const loadActiveUsage = async () => {
  const accountID = props.account.id
  const refreshKey = usageRefreshKey.value
  activeQueryLoading.value = true
  error.value = null
  try {
    const result = await adminAPI.accounts.getUsage(accountID, 'active', true)
    if (!unmounted.value && props.account.id === accountID) {
      usageInfo.value = result
      _usageCache.set(accountID, { data: result, ts: Date.now(), refreshKey })
    }
  } catch (e: any) {
    if (!unmounted.value && props.account.id === accountID) {
      error.value = t('common.error')
      console.error('Failed to load active usage:', e)
    }
  } finally {
    if (!unmounted.value) activeQueryLoading.value = false
  }
}

// The probe persists upstream quota state; refresh this cell so its compact
// bars and entitlement status reflect the newly observed snapshot.
const handleGrokProbed = async () => {
  await loadUsage({ source: 'active', bypassCache: true })
}

// ===== API Key quota progress bars =====

interface QuotaBarInfo {
  utilization: number
  resetsAt: string | null
}

const makeQuotaBar = (
  used: number,
  limit: number,
  startKey?: string
): QuotaBarInfo => {
  const utilization = limit > 0 ? (used / limit) * 100 : 0
  let resetsAt: string | null = null
  if (startKey) {
    const extra = props.account.extra as Record<string, unknown> | undefined
    const isDaily = startKey.includes('daily')
    const mode = isDaily
      ? (extra?.quota_daily_reset_mode as string) || 'rolling'
      : (extra?.quota_weekly_reset_mode as string) || 'rolling'

    if (mode === 'fixed') {
      // Use pre-computed next reset time for fixed mode
      const resetAtKey = isDaily ? 'quota_daily_reset_at' : 'quota_weekly_reset_at'
      resetsAt = (extra?.[resetAtKey] as string) || null
    } else {
      // Rolling mode: compute from start + period
      const startStr = extra?.[startKey] as string | undefined
      if (startStr) {
        const startDate = new Date(startStr)
        const periodMs = isDaily ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000
        resetsAt = new Date(startDate.getTime() + periodMs).toISOString()
      }
    }
  }
  return { utilization, resetsAt }
}

const hasApiKeyQuota = computed(() => {
  if (!supportsAccountQuota(props.account.type)) return false
  return (
    (props.account.quota_daily_limit ?? 0) > 0 ||
    (props.account.quota_weekly_limit ?? 0) > 0 ||
    (props.account.quota_limit ?? 0) > 0
  )
})

const quotaDailyBar = computed((): QuotaBarInfo | null => {
  const limit = props.account.quota_daily_limit ?? 0
  if (limit <= 0) return null
  return makeQuotaBar(props.account.quota_daily_used ?? 0, limit, 'quota_daily_start')
})

const quotaWeeklyBar = computed((): QuotaBarInfo | null => {
  const limit = props.account.quota_weekly_limit ?? 0
  if (limit <= 0) return null
  return makeQuotaBar(props.account.quota_weekly_used ?? 0, limit, 'quota_weekly_start')
})

const quotaTotalBar = computed((): QuotaBarInfo | null => {
  const limit = props.account.quota_limit ?? 0
  if (limit <= 0) return null
  return makeQuotaBar(props.account.quota_used ?? 0, limit)
})

const handleQuotaResetAccountUpdated = (account: Account) => {
  emit('account-updated', account)
}

const handleClaudeRedeemed = (outcome: ClaudeResetOutcome) => {
  if (outcome.account) emit('account-updated', outcome.account)
  void loadActiveUsage()
}

const handleOllamaCloudUsageUpdated = (state: NonNullable<Account['ollama_cloud_usage']>) => {
  emit('account-updated', { ...props.account, ollama_cloud_usage: state })
}

const handleOpenCodeGoUsageUpdated = (state: NonNullable<Account['opencode_go_usage']>) => {
  emit('account-updated', { ...props.account, opencode_go_usage: state })
}

// ===== What the details and the table row say about a state =====

const openAIUsageFailed = computed(() => Boolean(error.value || usageInfo.value?.error || usageInfo.value?.error_code))
/** Ollama Cloud and OpenCode Go bring their own usage to a key account. */
const providerUsage = computed(() => Boolean(props.account.ollama_cloud_usage || props.account.opencode_go_usage?.eligible))
const providerCell = computed(() => props.account.ollama_cloud_usage ? OllamaCloudUsageCell : providerUsage.value ? OpenCodeGoUsageCell : 'div')
const handleProviderUsageUpdated = (state: NonNullable<Account['ollama_cloud_usage']> & NonNullable<Account['opencode_go_usage']>) =>
  props.account.ollama_cloud_usage ? handleOllamaCloudUsageUpdated(state) : handleOpenCodeGoUsageUpdated(state)
/** The word says that the reading failed; the reason is what the provider or the network answered. */
const readingFailed = computed<UsageNote | null>(() => {
  if (needsReauth.value || isForbidden.value || !openAIUsageFailed.value) return null
  const openAI = props.account.platform === 'openai'
  // A refused question about an OpenAI quota does not make the account itself a limited one.
  const text = openAI && usageInfo.value?.error_code === 'rate_limited' ? t('admin.accounts.opencodeGo.failed') : usageErrorLabel.value
  const said = openAI ? t(`admin.accounts.usageWindow.${hasOpenAIQuotaObservation.value ? 'quotaRefreshFailedCached' : 'quotaRefreshFailedUnknown'}`) : text
  return { text, title: [said, error.value || usageInfo.value?.error].filter(Boolean).join(' '), tone: 'warn' }
})
const antigravityBlocked = computed(() => Boolean(isForbidden.value || needsReauth.value || usageInfo.value?.error || loading.value || error.value))
const grokForbiddenLabel = computed(() => usageInfo.value?.grok_entitlement_status || t('admin.accounts.forbidden'))
const geminiUnlimited = computed(() => props.account.platform === 'gemini' && showUsageWindows.value && !showGeminiTodayStats.value &&
  !(loading.value && !usageInfo.value) && !error.value && !geminiUsageAvailable.value)
const saysToday = computed(() => !showUsageWindows.value || isGeminiVertex.value || (props.account.platform === 'antigravity' && props.account.type === 'oauth'))

useUsageNote(() => needsReauth.value && { text: t('admin.accounts.needsReauth'), tone: 'crit' })
useUsageNote(() => isForbidden.value && { text: props.account.platform === 'grok' ? grokForbiddenLabel.value : forbiddenLabel.value, tone: 'crit' })
useUsageNote(() => readingFailed.value)
useUsageNote(() => hasIneligibleTiers.value && { text: t('admin.accounts.usageWindow.ineligible'), tone: 'warn' })
useUsageNote(() => Boolean(grokRetryAfterLabel.value) && { text: t('admin.accounts.usageWindow.grokRetryAfter', { time: grokRetryAfterLabel.value }), tone: 'warn' })
useUsageNote(() => shouldFetchUsage.value && loading.value && !usageInfo.value && { text: '', pending: true })
useUsageNote(() => Boolean(!grokIsFree.value && grokPrepaidMoneyLine.value?.showPrepaid) && { text: t('admin.accounts.usageWindow.grokPrepaid'), value: `¥${grokPrepaidMoneyLine.value?.prepaid}` })
useUsageNote(() => Boolean(aiCreditsDisplay.value) && { text: t('admin.accounts.aiCreditsBalance'), value: String(aiCreditsDisplay.value) })
useUsageNote(() => geminiUnlimited.value && { text: t('admin.accounts.gemini.rateLimit.unlimited') })
useUsageNote(() => {
  if (!saysToday.value) return null
  if (!props.todayStats) return props.todayStatsLoading ? { text: '', pending: true } : null
  const requests = formatCompactNumber(props.todayStats.requests, { allowBillions: false })
  return { text: t('admin.accounts.usageWindow.today'), detail: `${requests} ${t('admin.accounts.requestUnit')}`, value: `¥${cnyNumber(props.todayStats.cost)}` }
})

onMounted(() => {
  if (typeof window !== 'undefined') {
    desktopViewportMediaQuery = window.matchMedia(desktopViewportQuery)
    isDesktopViewport.value = desktopViewportMediaQuery.matches
    desktopViewportListener = (event: MediaQueryListEvent) => {
      isDesktopViewport.value = event.matches
    }
    if (typeof desktopViewportMediaQuery.addEventListener === 'function') {
      desktopViewportMediaQuery.addEventListener('change', desktopViewportListener)
    } else {
      desktopViewportMediaQuery.addListener(desktopViewportListener)
    }
  }

  if (isBatchManaged.value) {
    syncManagedUsageState()
    requestParentBatchUsage()
    return
  }

  if (!shouldAutoLoadUsageOnMount.value) return
  const source = isAnthropicOAuthOrSetupToken.value ? 'passive' : undefined
  requestAutoLoad(source)
})

watch(
  () => [props.batchedUsage, props.batchedUsageError, props.batchedUsageLoading, isBatchManaged.value] as const,
  () => {
    syncManagedUsageState()
  },
  { immediate: true, deep: true }
)

watch(isBatchManaged, (managed, wasManaged) => {
  if (managed && !wasManaged) {
    syncManagedUsageState()
    requestParentBatchUsage()
  }
})

watch(
  () => [props.account.id, props.account.platform, props.account.type, isBatchManaged.value] as const,
  ([accountID, platform, accountType, managed], [previousAccountID, previousPlatform, previousAccountType]) => {
    if (
      accountID === previousAccountID &&
      platform === previousPlatform &&
      accountType === previousAccountType
    ) {
      return
    }
    if (!managed || !shouldFetchUsage.value) return
    syncManagedUsageState()
    requestParentBatchUsage()
  },
  { flush: 'post' }
)

watch(usageRefreshKey, (nextKey, prevKey) => {
  if (!prevKey || nextKey === prevKey) return
  if (!shouldFetchUsage.value) return

  if (isBatchManaged.value) {
    requestParentBatchUsage(props.account.platform === 'openai' ? { force: true } : undefined)
    return
  }

  _usageCache.delete(props.account.id)
  requestAutoLoad(isAnthropicOAuthOrSetupToken.value ? 'passive' : undefined)
})

watch(
  () => props.manualRefreshToken,
  (nextToken, prevToken) => {
    if (nextToken === prevToken) return
    if (!shouldFetchUsage.value) return

    if (isBatchManaged.value) {
      requestParentBatchUsage({ force: true })
      return
    }

    const source = isAnthropicOAuthOrSetupToken.value ? 'passive' : undefined
    _usageCache.delete(props.account.id)
    loadUsage({ source, bypassCache: true }).catch((e) => {
      console.error('Failed to refresh usage after manual refresh:', e)
    })
  }
)

watch(
  [rootRef, () => anchorRef?.value, shouldLazyLoadOnMobile],
  () => {
    if (shouldLazyLoadOnMobile.value) {
      attachVisibilityObserver()
      return
    }
    detachVisibilityObserver()
  },
  { immediate: true, flush: 'post' }
)

watch(isDesktopViewport, (isDesktop) => {
  if (isDesktop) {
    detachVisibilityObserver()
    hasEnteredViewport.value = true
    flushPendingAutoLoad()
    return
  }
  hasEnteredViewport.value = false
  attachVisibilityObserver()
})

onUnmounted(() => {
  detachVisibilityObserver()
  if (desktopViewportMediaQuery && desktopViewportListener) {
    if (typeof desktopViewportMediaQuery.removeEventListener === 'function') {
      desktopViewportMediaQuery.removeEventListener('change', desktopViewportListener)
    } else {
      desktopViewportMediaQuery.removeListener(desktopViewportListener)
    }
  }
  desktopViewportListener = null
  desktopViewportMediaQuery = null
})
</script>
