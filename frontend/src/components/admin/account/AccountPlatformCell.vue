<template>
  <!-- Two lines in a row, one on a card: the provider; how it signs in and its plan. When the plan ends, what the provider may
       keep and what the account can do wait in the hint, and an account without them has none to stop at; a privacy setting
       that failed puts its mark on the second line. -->
  <div v-if="!more" class="ag-account-platform-hint" data-testid="account-identity">
    <span class="ag-account-platform" :data-card="mobile ? '' : undefined" :data-plan-line="planLine">
      <PlatformTypeBadge v-bind="badge" />
      <span v-if="tier" class="ag-platform-tier">{{ tier }}</span>
    </span>
  </div>
  <HelpTooltip v-else :spaced="false" width-class="w-max max-w-[320px]" class="ag-account-platform-hint" data-testid="account-identity">
    <template #trigger>
      <span class="ag-account-platform" data-more :data-card="mobile ? '' : undefined" :data-plan-line="planLine">
        <PlatformTypeBadge v-bind="badge" />
        <span v-if="tier" class="ag-platform-tier">{{ tier }}</span>
        <span v-if="privacyFailed" class="ag-account-platform-alert" aria-hidden="true">▲</span>
      </span>
    </template>
    <div class="ag-account-platform-facts">
      <span v-if="privacy" data-testid="account-privacy">{{ privacy }}</span>
      <PlatformTypeBadge v-bind="badge" />
      <span v-if="compact" class="ag-platform-compact">{{ compact }}</span>
    </div>
  </HelpTooltip>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import HelpTooltip from '@/components/common/HelpTooltip.vue'
import PlatformTypeBadge from '@/components/common/PlatformTypeBadge.vue'
import type { AccountPlatform, AccountType } from '@/types'
import { openAIPlanTypeLabel } from '@/utils/planType'

const props = defineProps<{
  platform: AccountPlatform
  type: AccountType
  authMode?: string
  planType?: string
  privacyMode?: string
  subscriptionExpiresAt?: string
  tier?: string | null
  /** What the account answers about compact requests, with the day it was asked. */
  compact?: string
  mobile?: boolean
}>()

const { t } = useI18n()
const badge = computed(() => ({
  platform: props.platform, type: props.type, authMode: props.authMode, planType: props.planType,
  privacyMode: props.privacyMode, subscriptionExpiresAt: props.subscriptionExpiresAt,
}))
const signsIn = computed(() => props.type === 'oauth' && ['openai', 'antigravity'].includes(props.platform))
// The badge has room for a word ("blocked"); the hint says what was blocked.
const PRIVACY: Record<string, string> = {
  training_off: 'privacyTrainingOff', training_set_cf_blocked: 'privacyCfBlocked', training_set_failed: 'privacyFailed',
  privacy_set: 'privacyAntigravitySet', privacy_set_failed: 'privacyAntigravityFailed',
}
const privacy = computed(() => signsIn.value && PRIVACY[props.privacyMode ?? ''] ? t(`admin.accounts.${PRIVACY[props.privacyMode!]}`) : '')
const privacyFailed = computed(() => signsIn.value && ['training_set_cf_blocked', 'training_set_failed', 'privacy_set_failed'].includes(props.privacyMode ?? ''))
// The second line holds 23 signs in a row at 1440, 16 on a laptop. A plan with a longer name takes the next line.
const planLine = computed(() => {
  const plan = (props.platform === 'openai' && openAIPlanTypeLabel(props.planType)) || props.planType || ''
  const signs = plan.length + 2 + (/agent/i.test(props.authMode ?? '') ? 14 : 5)
  return !plan || signs <= 16 ? undefined : signs <= 18 ? 'laptop' : signs <= 23 ? 'narrow' : 'own'
})
const more = computed(() => Boolean(props.compact || (signsIn.value && props.privacyMode) || (props.subscriptionExpiresAt && props.planType)))
</script>

<style scoped>
:root body .ag-account-platform-hint:not(#ag) { display: flex; justify-content: center; max-width: 100%; }
/* The shared badge's words, set as two centred lines: the provider in the row's type, 14/20, how it signs in under it, 12/16.
   Every column of the list has these two lines at the same heights. */
:root body .ag-account-platform:not(#ag) { display: flex; flex-flow: row wrap; align-items: center; align-content: center; justify-content: center; gap: 0 0.5ch; width: 100%; min-width: 0; }
@media (min-width: 1024px) { :root body td .ag-account-platform:not(#ag) { height: 40px; } }
.ag-account-platform[data-more] { cursor: help; }
:root body .ag-account-platform :deep(:is(.ag-platform-type, .ag-platform-primary, .ag-platform-plan-row):not(#ag)) { display: contents; }
:root body .ag-account-platform :deep(:is(.ag-platform-item, .ag-platform-item > span):not(#ag)), :root body .ag-platform-tier:not(#ag), :root body .ag-account-platform-alert:not(#ag) { font-size: var(--ag-type-caption) !important; line-height: var(--ag-lead-caption) !important; }
:root body .ag-account-platform :deep(.ag-platform-item:not(#ag)) { flex: none; gap: var(--ag-space-03); min-width: 0; max-width: 100%; padding: 0; background: transparent !important; }
:root body .ag-account-platform :deep(.ag-platform-primary > .ag-platform-item:first-child:not(#ag)) { flex: 1 0 100%; justify-content: center; font-weight: 600; }
:root body td .ag-account-platform :deep(.ag-platform-primary > .ag-platform-item:first-child:not(#ag):not(#ag)), :root body td .ag-account-platform :deep(.ag-platform-primary > .ag-platform-item:first-child:not(#ag):not(#ag) > span) { font-size: var(--ag-type-body) !important; line-height: var(--ag-lead-body) !important; white-space: nowrap; }
:root body .ag-account-platform :deep(.ag-platform-item:not(:first-child):not(#ag):not(#ag):not(#ag)), :root body .ag-account-platform :deep(.ag-platform-plan:not(#ag):not(#ag):not(#ag)), :root body .ag-platform-tier:not(#ag):not(#ag):not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .ag-account-platform :deep(.ag-platform-primary > .ag-platform-item:first-child > svg:not(#ag)) { flex: none; width: 16px; height: 16px; }
:root body .ag-account-platform :deep(.ag-platform-item:not(:first-child, .ag-platform-plan) > svg:not(#ag)), :root body .ag-account-platform :deep(.ag-platform-plan > svg:not(#ag)) { display: none; }
:root body .ag-account-platform :deep(:is(.ag-platform-privacy, .ag-platform-expiry):not(#ag)) { display: none; }
:root body .ag-account-platform :deep(.ag-platform-plan:not(#ag))::before, .ag-platform-tier::before { content: '·'; flex: none; width: auto; height: auto; margin-inline-end: 0.5ch; }
:root body .ag-account-platform :deep(.ag-platform-plan:not(#ag)) { gap: 0; }
:root body .ag-account-platform[data-plan-line='own'] :deep(.ag-platform-plan:not(#ag)::before) { content: none; }
:root body .ag-account-platform[data-plan-line='own'] :deep(.ag-platform-item:not(#ag):nth-child(2)) { flex: 1 0 100%; justify-content: center; }
.ag-account-platform-hint { container-type: inline-size; }
@container (max-width: 166px) {
  :root body .ag-account-platform[data-plan-line='narrow'] :deep(.ag-platform-plan:not(#ag)::before) { content: none; }
  :root body .ag-account-platform[data-plan-line='narrow'] :deep(.ag-platform-item:not(#ag):nth-child(2)) { flex: 1 0 100%; justify-content: center; }
}
@container (max-width: 130px) {
  :root body .ag-account-platform[data-plan-line='laptop'] :deep(.ag-platform-plan:not(#ag)::before) { content: none; }
  :root body .ag-account-platform[data-plan-line='laptop'] :deep(.ag-platform-item:not(#ag):nth-child(2)) { flex: 1 0 100%; justify-content: center; }
}
:root body .ag-platform-tier:not(#ag) { padding: 0; }
/* The mark hangs right of the words, so that they keep the axis, and it never stands on a line of its own. */
:root body .ag-account-platform-alert:not(#ag):not(#ag) { flex: none; width: 0; margin-inline-end: -0.5ch; color: var(--ag-warn-ink) !important; }
/* A card has the width for one line, from the left edge. */
:root body .ag-account-platform[data-card]:not(#ag):not(#ag) { justify-content: flex-start; }
:root body .ag-account-platform[data-card] :deep(.ag-platform-primary > .ag-platform-item:not(#ag):not(#ag)) { flex: none; }
/* Its mark stands under the card's box, so its word stands under the name. */
:root body .ag-account-platform[data-card] :deep(.ag-platform-primary > .ag-platform-item:first-child:not(#ag):not(#ag)) { gap: var(--ag-space-05); }
:root body .ag-account-platform[data-card] :deep(.ag-platform-primary > .ag-platform-item + .ag-platform-item:not(#ag))::before, :root body .ag-account-platform[data-card] :deep(.ag-platform-plan.ag-platform-plan:not(#ag):not(#ag))::before { content: '·'; width: auto; height: auto; margin-inline-end: 0.5ch; }
:root body .ag-account-platform[data-card] :deep(.ag-platform-primary > .ag-platform-item + .ag-platform-item:not(#ag)) { gap: 0; }
/* In the hint only what the row does not say, one fact a line. */
.ag-account-platform-facts { display: grid; justify-items: center; }
.ag-account-platform-facts :deep(.ag-platform-type), .ag-account-platform-facts :deep(.ag-platform-plan-row) { display: contents; }
:root body .ag-account-platform-facts :deep(:is(.ag-platform-primary, .ag-platform-plan, .ag-platform-privacy):not(#ag)) { display: none; }
:root body .ag-account-platform-facts :deep(:is(.ag-platform-item, .ag-platform-expiry):not(#ag):not(#ag)) { gap: var(--ag-space-03); padding: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
:root body .ag-account-platform-facts :deep(*:not(#ag):not(#ag)) { color: inherit !important; }
</style>
