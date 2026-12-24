<template>
  <!-- What the server has configured, for administrators. A channel is a title card with its state and the way to edit it;
       its groups are rows on the quarter lines; its mappings wait behind their count. -->
  <div data-testid="configured-channels" class="ag-sections configured-channel-list">
    <p v-if="error && channels.length" class="configured-line" role="alert">{{ t('catalog.refreshError') }}</p>
    <EmptyState v-else-if="error && !loading" role="alert" :title="t('catalog.configFailed')"><template #action><button type="button" class="btn btn-secondary" @click="refresh">{{ t('catalog.reload') }}</button></template></EmptyState>
    <div v-if="loading && !channels.length" class="ag-room-state" role="status"><LoadingSpinner /><span class="sr-only">{{ t('catalog.loadingConfig') }}</span></div>
    <EmptyState v-else-if="!filtered.length && !error" :title="channels.length ? t('catalog.noChannelsMatch') : t('catalog.noChannels')" />
    <SetSection v-for="channel in filtered" :key="channel.id" :title="channel.name" :level="2" bare class="configured-channel">
      <!-- Whether it runs and whether it restricts its models: who may call what is not a detail to be opened. -->
      <template #left><span class="configured-state"><span class="badge" :class="channel.status === 'active' ? 'badge-success' : 'badge-gray'">{{ channel.status === 'active' ? t('catalog.active') : t('catalog.inactive') }}</span><span v-if="channel.restrict_models" class="configured-restricted" :title="t('catalog.restricted')">{{ t('catalog.restrictedShort') }}</span></span></template>
      <template #right><RouterLink to="/admin/channels/pricing?view=custom" class="btn btn-secondary" :aria-label="`${t('catalog.editMapping')} · ${channel.name}`">{{ t('catalog.editMapping') }}</RouterLink></template>
      <div class="ag-sections">
        <p v-if="channel.description" class="configured-line">{{ channel.description }}</p>
        <ul v-if="groupsOf(channel).length" class="configured-rows">
          <li v-for="group in groupsOf(channel)" :key="group.id">
            <!-- A channel's only group carries its name: it is not said twice. -->
            <span v-if="named(channel)" class="configured-name"><strong :title="groupDisplayName(group.name, group.platform)">{{ groupDisplayName(group.name, group.platform) }}</strong><small>{{ platformLabel(group.platform) }}</small></span>
            <span v-else class="configured-name"><strong>{{ platformLabel(group.platform) }}</strong></span>
            <span>{{ group.rate_multiplier }}×</span>
            <span class="badge" :class="group.status === 'active' ? 'badge-success' : 'badge-gray'">{{ group.status === 'active' ? t('catalog.active') : t('catalog.inactive') }}</span>
          </li>
        </ul>
        <button v-if="mappingsOf(channel).length" type="button" class="configured-fold" :aria-expanded="opened.has(channel.id)" :aria-controls="`${uid}-${channel.id}`" @click="toggle(channel.id)">
          {{ t('catalog.mappings') }}<span>{{ mappingsOf(channel).length }}</span><Icon :name="opened.has(channel.id) ? 'chevronUp' : 'chevronDown'" size="xs" aria-hidden="true" />
        </button>
        <div v-show="opened.has(channel.id)" :id="`${uid}-${channel.id}`" class="configured-mappings">
          <ul class="configured-rows" data-mapping>
            <li v-for="row in mappingsOf(channel)" :key="`${row.platform}:${row.source}`">
              <span class="ag-model-id" :title="row.source">{{ row.source }}</span>
              <span>{{ platformLabel(row.platform) }}</span>
              <span v-if="row.source === row.target">→ {{ t('catalog.sameName') }}</span>
              <span v-else class="ag-model-id" :title="row.target">→ {{ row.target }}</span>
            </li>
          </ul>
          <p class="configured-note"><span>{{ channel.restrict_models ? t('catalog.restricted') : t('catalog.routing') }}</span><span>{{ t('catalog.accessDepends') }}</span></p>
        </div>
      </div>
    </SetSection>
    <p class="configured-note">{{ t('catalog.configured') }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import { list, type Channel } from '@/api/admin/channels'
import { getAllIncludingInactive } from '@/api/admin/groups'
import type { AdminGroup } from '@/types'
import { groupDisplayName } from '@/utils/groupDisplayName'
import { platformLabel } from '@/utils/platformColors'
const { t } = useI18n()
const uid = useId()
/** Channels whose mappings are open. */
const opened = reactive(new Set<number>())
const toggle = (id: number) => { if (!opened.delete(id)) opened.add(id) }
const groupsOf = (channel: Channel) => groups.value.filter(group => channel.group_ids.includes(group.id))
/** Whether the groups of a channel need their names: all of its rows read the same way. */
const named = (channel: Channel) => groupsOf(channel).some(group => groupDisplayName(group.name, group.platform) !== channel.name)
const mappingsOf = (channel: Channel) => Object.entries(channel.model_mapping).flatMap(([platform, mapping]) => Object.entries(mapping).map(([source, target]) => ({ platform, source, target })))
const props = defineProps<{ search: string }>()
const channels = ref<Channel[]>([])
const groups = ref<AdminGroup[]>([])
const loading = ref(false)
const error = ref(false)
const filtered = computed(() => {
  const q = props.search.trim().toLowerCase()
  const order = (name: string) => { const index = ['通用', '编程', '推理'].indexOf(name); return index < 0 ? 3 : index }
  return channels.value.filter(c => !q || [c.name, c.description, ...groups.value.filter(g => c.group_ids.includes(g.id)).map(g => g.name), ...Object.values(c.model_mapping).flatMap(m => Object.keys(m))].join(' ').toLowerCase().includes(q)).sort((a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name))
})
async function refresh() {
  if (loading.value) return
  loading.value = true
  try {
    const [first, allGroups] = await Promise.all([list(1, 100), getAllIncludingInactive()])
    const all = [...first.items]
    for (let page = 2; all.length < first.total; page++) {
      const next = await list(page, 100)
      if (!next.items.length) break
      all.push(...next.items)
    }
    channels.value = all
    groups.value = allGroups
    error.value = false
  } catch { error.value = true } finally { loading.value = false }
}
onMounted(refresh)
defineExpose({ refresh, loading })
</script>
<style scoped>
.configured-state { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; margin: auto; padding: 4px 8px; font-size: var(--ag-type-caption); line-height: 20px; }
.configured-restricted::before { content: '·'; margin-inline: 8px; }
:root body .configured-line:not(#ag) { display: flex; align-items: center; justify-content: center; min-height: var(--ag-band); margin: 0; padding: 12px 24px; font-size: var(--ag-type-body); line-height: 24px; text-align: center; text-wrap: balance; overflow-wrap: anywhere; }
/* Rows mirror: name over platform on the left wall, the rate on the axis, the state on the right wall. */
.configured-rows { display: grid; gap: 1px; margin: 0; padding: 0; list-style: none; }
.configured-rows > li { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr); gap: 0 16px; align-items: center; min-height: 64px; box-sizing: border-box; padding: 8px 24px; font-size: var(--ag-type-caption); line-height: 20px; font-variant-numeric: tabular-nums; text-align: center; }
.configured-rows > li + li::before { content: ''; position: absolute; inset: -1px 0 auto; height: 1px; background: color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
/* Names take one line; the whole of a very long one is its hint. */
.configured-rows > li > *, .configured-name > * { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.configured-rows > li > .badge { overflow: visible; }
.configured-rows > li > :first-child { text-align: left; }
.configured-name { display: grid; }
.configured-name > strong { font-size: var(--ag-type-body); font-weight: 600; line-height: 24px; }
.configured-name > small { font-size: var(--ag-type-caption); line-height: 20px; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent); }
.configured-rows > li > :last-child { justify-self: end; text-align: right; }
.configured-rows[data-mapping] > li { min-height: var(--ag-band); }
:root body .configured-fold:not(#ag) { display: flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: var(--ag-band); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-body); }
:root body .configured-fold > span:not(#ag) { color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; font-variant-numeric: tabular-nums; }
:root body .configured-fold:is(:hover, :focus-visible):not(#ag), :root body .configured-channel .ag-title-side .btn:is(:hover, :focus-visible):not(#ag) { outline: 1px solid var(--ag-ink); outline-offset: -5px; }
.configured-mappings > .configured-note { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent); }
:root body .configured-note:not(#ag) { margin: 0; padding: 16px 24px; font-size: var(--ag-type-caption); line-height: 20px; text-align: center; text-wrap: balance; }
.configured-note > span { display: block; }
:root:lang(zh) body .configured-note:not(#ag), :root:lang(zh) body .configured-line:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
@media (max-width: 767px) {
  /* The state and the restriction are too long for one line of half a phone, in Chinese they are not. */
  :root:not(:lang(zh)) body .configured-state:not(#ag) { flex-direction: column; }
  :root:not(:lang(zh)) body .configured-restricted:not(#ag)::before { content: none; }
  .configured-rows > li { grid-template-columns: minmax(0, 1fr) auto auto; gap: 0 16px; padding: 8px 16px; }
  .configured-name > strong { white-space: normal; overflow-wrap: anywhere; }
  /* A mapping on two lines: from whom, then to what; long names are written out. */
  .configured-rows[data-mapping] > li { grid-template-columns: minmax(0, 1fr) auto; }
  .configured-rows[data-mapping] > li > .ag-model-id { white-space: normal; overflow-wrap: anywhere; }
  .configured-rows[data-mapping] > li > :last-child { grid-column: 1 / -1; justify-self: start; text-align: left; }
}
@media (max-width: 359px) {
  :root body .configured-channel .ag-title-side > .btn:not(#ag):not(#ag) { font-size: var(--ag-type-caption); }
}
</style>
