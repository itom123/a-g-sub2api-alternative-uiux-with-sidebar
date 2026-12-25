<template>
  <LabGroups v-if="LabGroups" />
  <AppLayout v-else>
    <!-- Which group, at which rate, with which models. A channel is a title card; each of its groups a row of three rooms with
         the rate, the row's one figure, on the axis; its models stand under them like credits, on the same axis. -->
    <div class="models-groups-workspace ag-set" data-testid="models-groups-page" :aria-busy="Boolean(isRefreshing)">
      <RecordToolbar>
        <template #search><SearchInput v-model="searchQuery" :placeholder="t('catalog.searchHint')" /></template>
        <template #tools>
          <RouterLink to="/model-plaza" class="btn btn-secondary" :title="t('catalog.prices')"><Icon v-if="auth.isAdmin" name="priceTag" size="sm" aria-hidden="true" /><span>{{ t('catalog.prices') }}</span></RouterLink>
          <RouterLink v-if="auth.isAdmin" to="/admin/channels/pricing" class="btn btn-secondary" :title="t('catalog.manage')"><Icon name="cog" size="sm" aria-hidden="true" /><span>{{ t('catalog.manage') }}</span></RouterLink>
          <button type="button" class="btn btn-secondary" :title="t('catalog.refresh')" :aria-label="t('catalog.refresh')" :aria-busy="isRefreshing || undefined" @click="refresh"><Icon name="refresh" size="sm" :class="isRefreshing ? 'animate-spin' : ''" aria-hidden="true" /></button>
        </template>
      </RecordToolbar>
      <PricingVisibilityPanel v-if="auth.isAdmin" @changed="live.refresh(true)" />
      <ConfiguredChannels v-if="auth.isAdmin" ref="configured" :search="searchQuery" @clear="searchQuery = ''" />
      <template v-else>
        <p v-if="live.channelsError && live.channelsUpdatedAt" class="models-groups-line" role="alert"><StatusMark state="warn" />{{ t('catalog.refreshError') }}</p>
        <EmptyState v-else-if="live.channelsError && !live.loading" role="alert" :title="t('catalog.loadFailed')" :description="t('catalog.retryLogin')" retry @retry="refresh" />
        <!-- On its way: a channel's own shape in pale lines, so nothing jumps when it arrives. -->
        <div v-if="live.loading && !live.channelsUpdatedAt" class="models-groups-waiting">
          <span class="sr-only" role="status">{{ t('catalog.loadingGroups') }}</span>
          <div class="models-groups-line" aria-hidden="true"><span class="ag-waiting" style="--ag-wait: 16%" /></div>
          <div class="ag-rooms ag-figures models-groups-group" data-pair style="--ag-rooms: 3" aria-hidden="true"><div v-for="room in 3" :key="room"><span class="ag-waiting" /></div></div>
          <div class="models-groups-line" aria-hidden="true"><span class="ag-waiting" style="--ag-wait: 48%" /></div>
        </div>
        <EmptyState v-else-if="!live.channels.length && !live.channelsError" :title="t('catalog.noGroups')" :description="t('catalog.confirmAccess')"><template #action><RouterLink to="/profile" class="btn btn-secondary">{{ t('catalog.account') }}</RouterLink></template></EmptyState>
        <EmptyState v-else-if="!filtered.length && live.channels.length" :title="t('catalog.noMatches')"><template #action><button type="button" class="btn btn-secondary" @click="searchQuery = ''">{{ t('catalog.clear') }}</button></template></EmptyState>
        <SetSection v-for="(channel, index) in filtered" :key="`${channel.name}:${index}`" :title="channel.name" :level="2" bare class="models-groups-channel">
          <template #left />
          <template #right>
            <!-- On a phone the fold stands on the name's own line, its number alone. -->
            <button v-if="modelCount(channel)" type="button" class="btn btn-secondary models-groups-count" data-fold :aria-label="t('catalog.modelCount', modelCount(channel))" :aria-expanded="!folded.has(`${channel.name}:${index}`)" :aria-controls="`${uid}-models-${index}`" @click="toggleModels(`${channel.name}:${index}`)">
              <span class="models-groups-count-words">{{ t('catalog.modelCount', modelCount(channel)) }}</span><span class="models-groups-count-number" aria-hidden="true">{{ modelCount(channel) }}</span><Icon :name="folded.has(`${channel.name}:${index}`) ? 'chevronDown' : 'chevronUp'" size="xs" aria-hidden="true" />
            </button>
          </template>
          <div :id="`${uid}-models-${index}`" class="ag-sections">
            <p v-if="channel.description" class="models-groups-line models-groups-description">{{ channel.description }}</p>
            <template v-for="section in channel.platforms" :key="section.platform">
              <dl v-for="group in section.groups" :key="group.id" class="ag-rooms ag-figures models-groups-group" data-pair style="--ag-rooms: 3">
                <!-- Whose models, and how they are billed. A channel's only group carries its name: it is not said twice, the
                     room says the platform. -->
                <div>
                  <dt>{{ named(channel) ? platformLabel(section.platform) : t('modelPlaza.filters.platformLabel') }}</dt>
                  <dd class="models-groups-name">{{ named(channel) ? groupDisplayName(group.name, group.platform) : platformLabel(section.platform) }}</dd>
                  <dd class="ag-figure-note"><span class="sr-only">{{ t('catalog.billedBy') }} </span>{{ group.subscription_type === 'subscription' ? t('catalog.subscription') : group.is_exclusive ? t('catalog.exclusive') : t('catalog.metered') }}</dd>
                </div>
                <div class="models-groups-rate"><dt>{{ live.rates[group.id] != null ? t('catalog.personal') : t('catalog.group') }}</dt><dd>{{ live.rates[group.id] ?? group.rate_multiplier }}×</dd><dd v-if="group.peak_rate_enabled" class="ag-figure-note">{{ t('catalog.peakShort', { window: formatPeakRateWindow(group, serverTimezoneLabel(app.cachedPublicSettings?.server_utc_offset)) }) }}</dd></div>
                <div class="models-groups-open"><dt class="sr-only">{{ t('catalog.rate') }}</dt><dd><RouterLink :to="{ path: '/model-plaza', query: { group: group.id } }" class="btn btn-secondary" :aria-label="`${t('catalog.groupPrices')} · ${groupDisplayName(group.name, group.platform)}`">{{ t('catalog.groupPrices') }}</RouterLink></dd></div>
              </dl>
              <template v-if="!folded.has(`${channel.name}:${index}`)">
                <div v-if="visibleModels(section.supported_models).length" class="models-groups-model-list" role="group" :aria-label="t('catalog.models')"><SupportedModelChip v-for="model in visibleModels(section.supported_models)" :key="`${model.platform}:${model.name}`" :model="model" pricing-key-prefix="availableChannels.pricing" :no-pricing-label="t('catalog.unavailable')" :show-platform="false" :platform-hint="section.platform" /></div>
                <p v-else class="models-groups-line">{{ t('catalog.noModels') }}</p>
              </template>
            </template>
          </div>
        </SetSection>
      </template>
      <!-- The one word about money, the page's two ways on, and under them what the first of them opens. -->
      <footer class="ag-part models-groups-foot">
        <PricingCurrencyNote class="ag-frameless" />
        <div class="ag-floor">
          <button type="button" class="btn btn-secondary" :aria-expanded="explained" :aria-controls="`${uid}-help`" @click="explained = !explained">{{ t('catalog.help') }}</button>
          <RouterLink to="/keys" class="btn btn-secondary">{{ t('catalog.keys') }}</RouterLink>
        </div>
        <div v-show="explained" :id="`${uid}-help`" class="models-groups-help">
          <p>{{ t('catalog.groupHint') }}</p><p>{{ t('catalog.focusHint') }}</p><p>{{ t('catalog.accessHint') }}</p>
        </div>
      </footer>
    </div>
  </AppLayout>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import PricingVisibilityPanel from '@/features/pricing-controls/PricingVisibilityPanel.vue'
import ConfiguredChannels from '@/components/channels/ConfiguredChannels.vue'
import SupportedModelChip from '@/components/channels/SupportedModelChip.vue'
import StatusMark from '@/components/user/monitor/StatusMark.vue'
import PricingCurrencyNote from '@/components/modelPlaza/PricingCurrencyNote.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import { useAuthStore } from '@/stores/auth'
import { useAppStore } from '@/stores/app'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import type { UserAvailableChannel, UserSupportedModel } from '@/api/channels'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
import { formatPeakRateWindow, serverTimezoneLabel } from '@/utils/peak-rate'

const LabGroups = import.meta.env.VITE_AG_DESIGN_LAB === '1' ? defineAsyncComponent(() => import('@/features/model-instruments/lab/LabGroups.vue')) : null
const { t } = useI18n()
const uid = useId()
const live = useLivePricingCatalog()
const app = useAppStore()
const auth = useAuthStore()
const configured = ref<InstanceType<typeof ConfiguredChannels>>()
const searchQuery = ref('')
const explained = ref(false)
/** Channels whose model names are folded away. */
const folded = reactive(new Set<string>())
const toggleModels = (key: string) => { if (!folded.delete(key)) folded.add(key) }
const isRefreshing = computed(() => auth.isAdmin ? configured.value?.loading : live.loading)
function refresh() {
  if (auth.isAdmin) configured.value?.refresh()
  else void live.refresh(true)
}
const modelCount = (channel: UserAvailableChannel) => new Set(channel.platforms.flatMap(section => visibleModels(section.supported_models).map(model => `${model.platform || section.platform}:${model.name}`))).size
/** Whether the groups of a channel need their names: all of its rows read the same way. */
const named = (channel: UserAvailableChannel) => channel.platforms.flatMap(section => section.groups).some(group => groupDisplayName(group.name, group.platform) !== channel.name)
function visibleModels(models: UserSupportedModel[]) { return models.filter(model => model.name !== '__other__') }
const filtered = computed(() => {
  const query = searchQuery.value.trim().toLowerCase()
  return live.channels.filter(channel => !query || [channel.name, channel.description, ...channel.platforms.flatMap(section => [section.platform, ...section.groups.flatMap(group => [group.name, groupDisplayName(group.name, group.platform)]), ...visibleModels(section.supported_models).map(model => model.name)])].join(' ').toLowerCase().includes(query))
})
</script>
<style scoped>
/* A group's name is its room's title, how it is billed the note under it. The rate is the row's figure. */
:root body .ag-figures dd.models-groups-name:not(#ag):not(#ag) { font-size: var(--ag-type-subtitle); line-height: var(--ag-lead-subtitle); text-wrap: balance; }
/* The way to the prices is the last room itself. */
:root body .ag-figures > .models-groups-open:not(#ag):not(#ag) { padding: 0; }
:root body .models-groups-open > dd:not(#ag):not(#ag) { display: grid; width: 100%; height: 100%; }
:root body .models-groups-open .btn:not(#ag):not(#ag) { justify-content: center; width: 100%; height: 100%; min-height: var(--ag-band); border: 0 !important; font-size: var(--ag-type-body); }
/* A name of several lines leaves the rate where it is read: right under its label. */
:root body .ag-figures > .models-groups-rate > dd:not(.ag-figure-note):not(#ag):not(#ag) { align-self: start; }
:root body .models-groups-open .btn:focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
:root body .models-groups-count:not(#ag) { gap: var(--ag-gap-icon); }
.models-groups-count-number { display: none; }
.models-groups-model-list { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 var(--ag-space-07); padding: var(--ag-space-05) var(--ag-space-06); }
:root body .models-groups-line:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-04); min-height: var(--ag-band); margin: 0; padding: var(--ag-space-04) var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
/* What the owner wrote about a channel belongs to its name: 16px under it, and 16px over the first group. */
:root body .models-groups-description:not(#ag):not(#ag) { min-height: 0; padding-block: var(--ag-space-02) var(--ag-space-05); }
/* The pale rooms are as high as a group's: its label, its figure and its note. */
.models-groups-waiting { --figure: var(--ag-lead-heading); display: grid; grid-template-columns: minmax(0, 1fr); }
.models-groups-waiting > .ag-rooms { border-block: var(--ag-line) solid var(--ag-wall) !important; }
:root body .models-groups-waiting .ag-figures > div:not(#ag):not(#ag) { display: flex; align-items: center; min-height: calc(2 * var(--ag-pad-room) + 2 * var(--ag-lead-caption) + 2 * var(--ag-space-02) + var(--figure)); }
:root body .models-groups-waiting > .models-groups-line:last-child:not(#ag):not(#ag) { min-height: var(--ag-size-xl); }
.models-groups-help { display: grid; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-06); text-align: center; }
:root body .models-groups-help > p:not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* Chinese breaks between clauses where the line holds one; on a phone it breaks by its own rules, never before a stop. */
@media (min-width: 768px) { :root:lang(zh) body .models-groups-help > p:not(#ag), :root:lang(zh) body .models-groups-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
@media (max-width: 767px) {
  /* A sentence of two lines keeps its mark at its first word. */
  :root body .models-groups-line[role='alert']:not(#ag) { display: block; }
  .models-groups-line > .status-mark { margin-inline-end: var(--ag-gap-icon); }
  .models-groups-count-words { display: none; }
  .models-groups-count-number { display: inline; }
  :root body .models-groups-count:not(#ag):not(#ag) { margin-inline: 0; }
  /* The peak hours use the room's sides rather than break in the middle of a time. */
  :root body .models-groups-rate > .ag-figure-note:not(#ag) { max-width: none; margin-inline: calc(-1 * var(--ag-space-04)); }
  .models-groups-waiting { --figure: var(--ag-lead-title); }
  :root body .models-groups-waiting .ag-figures > div:last-child:not(#ag):not(#ag) { min-height: var(--ag-band); padding-block: 0; }
  .models-groups-model-list { gap: 0 var(--ag-space-06); padding: var(--ag-space-03) var(--ag-space-05); }
}
@media (max-width: 359px) { :root body .ag-figures dd.models-groups-name:not(#ag):not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); } }
</style>
