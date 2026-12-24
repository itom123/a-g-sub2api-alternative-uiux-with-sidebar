<template>
  <!-- What the monitor counts and how it judges. Sections edge to edge in the dialog, one floor that stays in sight. -->
  <section class="monitor-settings">
    <div class="ag-sections">
      <p v-if="!systemModeV2" class="monitor-settings-notice" role="status">
        {{
          t('channelMonitorV2.settings.modeBanner', {
            mode: systemModeLabel,
            modeV2: t('channelMonitorV2.settings.modeV2'),
          })
        }}
        <router-link to="/admin/settings">{{ t('admin.settings.tabs.features') }}</router-link>
      </p>

      <!-- On their way: rows of settings in pale lines, as tall as the dialog will be. -->
      <div v-if="loading" class="monitor-settings-waiting" role="status">
        <span class="sr-only">{{ t('channelMonitorV2.settings.loading') }}</span>
        <div v-for="row in 12" :key="row" aria-hidden="true"><span class="ag-waiting" /><span class="ag-waiting" /></div>
      </div>

      <EmptyState v-else-if="!draft" role="alert" :title="t('channelMonitorV2.settings.loadFailed')" retry @retry="load" />

      <template v-else>
        <div class="ag-form">
          <SettingRow :label="t('channelMonitorV2.settings.enableTitle')" :hint="t('channelMonitorV2.settings.enableHint')">
            <Toggle v-model="draft.enabled" compact :aria-label="t('channelMonitorV2.settings.enableTitle')" />
          </SettingRow>
          <SettingRow :label="t('channelMonitorV2.settings.refreshTitle')" :hint="t('channelMonitorV2.settings.refreshHint')">
            <div class="tabs" role="radiogroup" :aria-label="t('channelMonitorV2.settings.refreshAria')" @keydown="navigateOptions">
              <button
                v-for="seconds in ([60, 300] as const)"
                :key="seconds"
                type="button"
                class="tab"
                role="radio"
                :aria-checked="draft.refresh_interval_seconds === seconds"
                :tabindex="draft.refresh_interval_seconds === seconds ? 0 : -1"
                :class="draft.refresh_interval_seconds === seconds ? 'tab-active' : ''"
                @click="draft.refresh_interval_seconds = seconds"
              >{{ seconds / 60 }} {{ t('common.minutes') }}</button>
            </div>
          </SettingRow>
        </div>

        <!-- Each platform is a row on the title card's own lines: its name at the left wall, the models that get a line of
             their own, its switch at the right wall. -->
        <SetSection :title="t('channelMonitorV2.settings.platformsTitle')" bare>
          <template v-if="availablePlatforms.length" #left>
            <Select
              v-model="selectedPlatform"
              class="ag-fill"
              :options="availablePlatforms"
              :aria-label="t('channelMonitorV2.settings.selectPlatform')"
              :placeholder="t('channelMonitorV2.settings.selectPlatform')"
              :disabled="saving"
            />
          </template>
          <template v-if="availablePlatforms.length" #right>
            <button type="button" class="btn btn-secondary" :disabled="saving || !selectedPlatform" @click="addPlatform">{{ t('channelMonitorV2.settings.addPlatform') }}</button>
          </template>
          <div class="ag-sections monitor-settings-platforms">
            <div v-for="platform in draft.platforms" :key="platform.platform" class="monitor-settings-platform">
              <strong>{{ platformLabel(platform.platform) }}</strong>
              <div class="monitor-settings-models">
                <input
                  :aria-label="platformLabel(platform.platform) + ' · ' + t('channelMonitorV2.settings.platformsTitle')"
                  class="input"
                  :value="platform.models.join(', ')"
                  type="text"
                  :placeholder="t('channelMonitorV2.settings.badgeAllModels')"
                  @change="setModels(platform, $event)"
                />
                <p class="input-hint">{{ t('channelMonitorV2.settings.platformsHint') }}</p>
              </div>
              <div class="monitor-settings-switch"><Toggle v-model="platform.enabled" compact :aria-label="platformLabel(platform.platform)" /></div>
            </div>
          </div>
        </SetSection>

        <!-- Nothing ticked means every group. -->
        <SetSection :title="t('channelMonitorV2.settings.groupsTitle')" bare>
          <template #left />
          <template #right>
            <button v-if="draft.group_ids.length" type="button" class="btn btn-secondary" @click="draft.group_ids = []">{{ t('channelMonitorV2.settings.groupsAll') }}</button>
            <span v-else class="ag-title-word">{{ t('channelMonitorV2.settings.groupsAll') }}</span>
          </template>
          <ChoiceRooms v-if="groups.length" :fit="[2]" :label="t('channelMonitorV2.settings.groupsTitle')" :options="groupChoices" :selected="draft.group_ids" @toggle="toggleGroup" />
          <p v-else class="ag-room-state">{{ t('channelMonitorV2.settings.groupsEmpty') }}</p>
        </SetSection>

        <!-- A tick puts the category into this list: it no longer counts. -->
        <SetSection :title="t('channelMonitorV2.settings.errorsTitle')" bare>
          <template #left />
          <template #right><span class="ag-title-word">{{ t('channelMonitorV2.settings.ignoredShort', { ignored: draft.ignored_error_categories?.length || 0, total: errorCategories.length }) }}</span></template>
          <ChoiceRooms class="monitor-settings-codes" :fit="[2]" :label="t('channelMonitorV2.settings.errorsTitle')" :options="errorChoices" :selected="draft.ignored_error_categories || []" @toggle="toggleIgnoredCategory" />
        </SetSection>

        <!-- Pairs: when to look on the left, when it is a fault on the right. -->
        <SetSection class="monitor-settings-thresholds" :title="t('channelMonitorV2.settings.healthTitle')">
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.minimumSample') }}</span><input v-model.number="draft.health_thresholds.minimum_sample" class="input" type="number" min="1" max="10000" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.targetTtft') }}</span><input v-model.number="draft.health_thresholds.target_ttft_ms" class="input" type="number" min="1" step="100" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.warningError') }}</span><input v-model.number="warningErrorPercent" class="input" type="number" min="0" max="100" step="0.1" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.criticalError') }}</span><input v-model.number="criticalErrorPercent" class="input" type="number" min="0" max="100" step="0.1" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.warningTtft') }}</span><input v-model.number="draft.health_thresholds.warning_ttft_ms" class="input" type="number" min="1" step="100" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.criticalTtft') }}</span><input v-model.number="draft.health_thresholds.critical_ttft_ms" class="input" type="number" min="1" step="100" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.warningCache') }}</span><input v-model.number="warningCachePercent" class="input" type="number" min="0" max="100" step="0.1" /></label>
          <label class="monitor-settings-field"><span class="input-label">{{ t('channelMonitorV2.settings.fields.criticalCache') }}</span><input v-model.number="criticalCachePercent" class="input" type="number" min="0" max="100" step="0.1" /></label>
        </SetSection>

        <button type="button" class="monitor-settings-fold" :aria-expanded="explained" :aria-controls="`${uid}-contract`" @click="explained = !explained">{{ t('channelMonitorV2.settings.userContractTitle') }}<Icon :name="explained ? 'chevronUp' : 'chevronDown'" size="xs" aria-hidden="true" /></button>
        <div v-show="explained" :id="`${uid}-contract`" class="monitor-settings-about">
          <p>{{ t('channelMonitorV2.settings.description') }}</p>
          <p>{{ namedModelCount === 0 ? t('channelMonitorV2.settings.namedModelsEmpty') : t('channelMonitorV2.settings.namedModelsCount', { count: namedModelCount }) }}</p>
          <p>{{ t('channelMonitorV2.settings.errorsHint') }}</p>
          <p>{{ t('channelMonitorV2.settings.healthHint') }}</p>
          <p>{{ t('channelMonitorV2.settings.userContract.health') }}</p>
          <p>{{ t('channelMonitorV2.settings.userContract.trend') }}</p>
          <p>{{ t('channelMonitorV2.settings.userContract.latency') }}</p>
          <p>{{ t('channelMonitorV2.settings.userContract.models') }}</p>
        </div>

        <div class="ag-floor monitor-settings-floor" data-bleed>
          <button type="button" class="btn btn-primary" :disabled="saving || !dirty" @click="save">{{ t('channelMonitorV2.settings.save') }}</button>
        </div>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { navigateOptions } from '@/utils/optionNavigation'
import ChoiceRooms from '@/components/admin/group/ChoiceRooms.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import { CONCRETE_PLATFORM_OPTIONS } from '@/constants/platforms'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import { platformLabel } from '@/utils/platformColors'
import { useAppStore } from '@/stores/app'
import { extractApiErrorMessage } from '@/utils/apiError'
import { getChannelMonitorMode, isChannelMonitorV2Mode } from '@/utils/featureFlags'
import {
  getConfig,
  updateConfig,
  MONITOR_ERROR_CATEGORIES,
  type MonitorConfig,
} from '@/api/channelMonitorV2'
import { adminAPI } from '@/api/admin'
import type { AdminGroup } from '@/types'

const { t, te } = useI18n()
const uid = useId()
const explained = ref(false)
const appStore = useAppStore()
const loading = ref(true)
const saving = ref(false)
const draft = ref<MonitorConfig | null>(null)
const original = ref('')
const groups = ref<AdminGroup[]>([])
const selectedPlatform = ref('')
const availablePlatforms = computed(() =>
  CONCRETE_PLATFORM_OPTIONS.filter(
    (option) => !draft.value?.platforms.some((platform) => platform.platform === option.value)
  )
)

function addPlatform() {
  if (!draft.value || !availablePlatforms.value.some((option) => option.value === selectedPlatform.value)) return
  draft.value.platforms.push({ platform: selectedPlatform.value, enabled: true, models: [] })
  selectedPlatform.value = ''
}

const dirty = computed(() => (draft.value ? JSON.stringify(draft.value) !== original.value : false))
const namedModelCount = computed(
  () => draft.value?.platforms.filter((p) => p.enabled).reduce((sum, p) => sum + p.models.length, 0) || 0
)
const errorCategories = MONITOR_ERROR_CATEGORIES
/** System settings mode must be v2 for aggregation to run; config remains editable for prep. */
const systemModeV2 = computed(() => isChannelMonitorV2Mode())
const systemModeLabel = computed(() => {
  if (!appStore.cachedPublicSettings?.channel_monitor_enabled) {
    return t('channelMonitorV2.settings.modeClosed')
  }
  return getChannelMonitorMode() === 'v1'
    ? t('channelMonitorV2.settings.modeV1')
    : t('channelMonitorV2.settings.modeV2')
})
const defaultThresholds = {
  minimum_sample: 50,
  warning_error_rate: 0.05,
  critical_error_rate: 0.20,
  target_ttft_ms: 3000,
  warning_ttft_ms: 3000,
  critical_ttft_ms: 10000,
  // Higher is better: below 85% watch, below 60% critical.
  warning_cache_rate: 0.85,
  critical_cache_rate: 0.60,
  error_weight: 0.60,
  ttft_weight: 0.20,
  cache_weight: 0.20,
}

/** Factory ignored categories (matches backend DefaultChannelMonitorV2IgnoredErrorCategories). */
const defaultIgnoredErrorCategories = [
  'authentication',
  'client_cancelled',
  'content_policy',
  'context_limit',
  'group_access',
  'model_unsupported',
  'not_found',
  'quota_or_balance',
] as const
function percentModel(key: 'warning_error_rate' | 'critical_error_rate' | 'warning_cache_rate' | 'critical_cache_rate') {
  return computed({
    get: () => ((draft.value?.health_thresholds?.[key] ?? defaultThresholds[key]) * 100),
    set: (value: number) => {
      if (!draft.value) return
      draft.value.health_thresholds[key] = Math.max(0, Math.min(100, Number(value) || 0)) / 100
    },
  })
}
const warningErrorPercent = percentModel('warning_error_rate')
const criticalErrorPercent = percentModel('critical_error_rate')
const warningCachePercent = percentModel('warning_cache_rate')
const criticalCachePercent = percentModel('critical_cache_rate')

function setModels(platform: MonitorConfig['platforms'][number], event: Event) {
  platform.models = [
    ...new Set(
      (event.target as HTMLInputElement).value
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean)
    ),
  ].sort()
}

function toggleGroup(id: number) {
  if (!draft.value) return
  draft.value.group_ids = draft.value.group_ids.includes(id)
    ? draft.value.group_ids.filter((value) => value !== id)
    : [...draft.value.group_ids, id].sort((a, b) => a - b)
}

function toggleIgnoredCategory(category: string) {
  if (!draft.value) return
  const current = new Set(draft.value.ignored_error_categories || [])
  if (current.has(category)) current.delete(category)
  else current.add(category)
  draft.value.ignored_error_categories = [...current].sort()
}

function categoryLabel(category: string) {
  const key = `channelMonitorV2.errorCategories.${category}`
  return te(key) ? t(key) : category
}

const groupChoices = computed(() => groups.value.map(group => ({ value: group.id, label: group.name, note: `${platformLabel(group.platform)} · #${group.id}` })))
const errorChoices = computed(() => errorCategories.map(category => ({ value: category as string, label: categoryLabel(category), note: category as string })))

function normalizeConfig(value: MonitorConfig): MonitorConfig {
  const ignored = value.ignored_error_categories
  return {
    ...value,
    health_thresholds: { ...defaultThresholds, ...(value.health_thresholds || {}) },
    // Preserve explicit empty arrays from the server (operator cleared all).
    ignored_error_categories: [
      ...(ignored == null ? [...defaultIgnoredErrorCategories] : ignored),
    ].sort(),
  }
}

async function load() {
  loading.value = true
  try {
    const [value, groupRows] = await Promise.all([getConfig(), adminAPI.groups.getAllIncludingInactive()])
    const normalized = normalizeConfig(value)
    draft.value = structuredClone(normalized)
    groups.value = groupRows
    original.value = JSON.stringify(normalized)
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.settings.loadFailed')))
  } finally {
    loading.value = false
  }
}

async function save() {
  if (!draft.value) return
  saving.value = true
  try {
    const payload = normalizeConfig(draft.value)
    const value = await updateConfig(payload)
    const normalized = normalizeConfig(value)
    draft.value = structuredClone(normalized)
    original.value = JSON.stringify(normalized)
    appStore.showSuccess(t('channelMonitorV2.settings.saveSuccess'))
  } catch (error) {
    appStore.showError(extractApiErrorMessage(error, t('channelMonitorV2.settings.saveFailed')))
    await load()
  } finally {
    saving.value = false
  }
}

onMounted(load)
</script>

<style scoped>
/* The panel is a dialog's whole body: its rooms reach the dialog's walls. */
.monitor-settings { margin: calc(var(--ag-margin) * -1); }
:root body .monitor-settings-notice:not(#ag) { margin: 0; padding: var(--ag-space-05) var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
.monitor-settings-notice > a { font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.monitor-settings .ag-setting-control > .tabs { min-width: 192px; }

.monitor-settings-platform { display: grid; grid-template-columns: calc((100% - 3px) / 4) minmax(0, 1fr) calc((100% - 3px) / 4); gap: var(--ag-gap-wall); background: var(--ag-wall); }
.monitor-settings-platform > * { min-width: 0; background: var(--ag-paper); }
.monitor-settings-switch { display: flex; align-items: center; justify-content: flex-end; min-height: var(--ag-band); padding-inline: var(--ag-pad-room); }
:root body .monitor-settings-platform > strong:not(#ag) { display: flex; align-items: center; padding-inline: var(--ag-pad-room) var(--ag-space-03); font-size: var(--ag-type-body); font-weight: 600; }
.monitor-settings-models { position: relative; display: grid; }
:root body .monitor-settings-models > .input:not(#ag) { width: 100%; height: var(--ag-band) !important; margin: 0; padding: 0 var(--ag-pad-x); border: 0 !important; line-height: var(--ag-lead-body); }
:root body .monitor-settings-models > .input:focus:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-2 * var(--ag-focus)); }

/* Under its title a list begins with a line, like every section's rooms: its walls never hang in the air. */
.monitor-settings-platforms { border-top: var(--ag-line) solid var(--ag-wall) !important; }
.monitor-settings-waiting > div { display: flex; align-items: center; justify-content: space-between; min-height: var(--ag-row-list-tall); padding-inline: var(--ag-pad-room); }
.monitor-settings-waiting .ag-waiting { --ag-wait: 32%; margin: 0; }
.monitor-settings-waiting .ag-waiting:last-child { --ag-wait: var(--ag-size-md); }


/* A category's code is one long word: where the room is too narrow for it, it breaks and never leaves the dialog. */
.monitor-settings-codes { overflow-wrap: anywhere; }

.monitor-settings-field { display: flex; flex-direction: column; min-width: 0; }
:root body .monitor-settings-fold:not(#ag) { display: flex; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: var(--ag-band); border: 0 !important; font-size: var(--ag-type-body); }
:root body .monitor-settings-fold:hover:not(#ag) { background: var(--ag-hover) !important; }
:root body .monitor-settings-fold:focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
.monitor-settings-about { display: grid; justify-items: center; gap: var(--ag-space-03); padding: var(--ag-space-06); text-align: center; }
:root body .monitor-settings-about > p:not(#ag) { max-width: var(--ag-measure); margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
/* Chinese breaks between clauses where the line holds one; on a phone it breaks by its own rules, never before a stop. */
@media (min-width: 768px) { :root:lang(zh) body .monitor-settings-about > p:not(#ag), :root:lang(zh) body .monitor-settings-notice:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
/* On a phone a sentence is reading type (owner, 10 December 2026). */
@media (max-width: 639px) { :root body .monitor-settings-about > p:not(#ag) { font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); } }
/* The way to keep the changes stays in sight, on the dialog's lower wall. */
:root body .monitor-settings-floor:not(#ag):not(#ag) { position: sticky; z-index: 2; bottom: calc(var(--ag-margin) * -1); margin: calc(-1 * var(--ag-gap-wall)) 0 0; padding: 0; }
@media (max-width: 767px) {
  /* A platform: its name and its switch on one line, its models on the next. */
  .monitor-settings-platform { grid-template-columns: minmax(0, 1fr) auto; column-gap: 0; }
  .monitor-settings-platform > .monitor-settings-models { grid-row: 2; grid-column: 1 / -1; }
}
</style>
