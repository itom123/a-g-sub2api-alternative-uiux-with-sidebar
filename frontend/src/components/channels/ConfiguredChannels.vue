<template>
  <div data-testid="configured-channels" class="configured-channel-list">
    <p class="mb-4 leading-relaxed">{{ t('catalog.configured') }}</p>
    <EmptyState v-if="error" role="alert" :title="t('catalog.configFailed')" :description="t('catalog.retry')" />
    <p v-else-if="loading && !channels.length">{{ t('catalog.loadingConfig') }}</p>
    <EmptyState v-else-if="!filtered.length" :title="channels.length ? t('catalog.noChannelsMatch') : t('catalog.noChannels')" />
    <section v-for="channel in filtered" :key="channel.id" class="configured-channel">
      <header class="flex flex-wrap items-baseline justify-between gap-3 border-b pb-4">
        <h2 class="text-2xl font-bold">{{ channel.name }}</h2>
        <span class="ag-status">{{ channel.status === 'active' ? t('catalog.active') : t('catalog.inactive') }}</span>
      </header>
      <p class="my-4 leading-relaxed">{{ channel.description || t('catalog.noDescription') }}</p>
      <div class="flex flex-wrap gap-3">
        <div v-for="group in groups.filter(g => channel.group_ids.includes(g.id))" :key="group.id" class="flex flex-wrap items-baseline gap-3 border p-3">
          <strong>{{ groupDisplayName(group.name, group.platform) }}</strong>
          <span>{{ group.platform }} · {{ group.rate_multiplier }}× · {{ group.status === 'active' ? t('catalog.enabled') : t('catalog.disabled') }}</span>
        </div>
      </div>
      <details class="configured-model-mappings"><summary>{{ t('catalog.mappings') }} · {{ Object.values(channel.model_mapping).reduce((count, mapping) => count + Object.keys(mapping).length, 0) }}</summary>
      <ul class="grid gap-2 sm:grid-cols-2">
        <template v-for="(mapping, platform) in channel.model_mapping" :key="platform">
          <li v-for="(target, source) in mapping" :key="source" class="min-w-0 border p-3 text-sm">
            <span class="ag-model-id">{{ source }}</span><span v-if="source !== target"> → {{ target }}</span>
            <span class="ml-2">{{ platform }}</span>
          </li>
        </template>
      </ul>
      </details>
      <p class="my-3 text-sm">{{ channel.restrict_models ? t('catalog.restricted') : t('catalog.routing') }} {{ t('catalog.accessDepends') }}</p>
      <RouterLink to="/admin/channels/pricing?view=custom" class="btn btn-secondary">{{ t('catalog.editMapping') }}</RouterLink>
    </section>
  </div>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import EmptyState from '@/components/common/EmptyState.vue'
import { computed, onMounted, ref } from 'vue'
import { list, type Channel } from '@/api/admin/channels'
import { getAllIncludingInactive } from '@/api/admin/groups'
import type { AdminGroup } from '@/types'
import { groupDisplayName } from '@/utils/groupDisplayName'
const { t } = useI18n()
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
.configured-channel-list { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 24px; }
.configured-channel-list > p, .configured-channel-list > :not(section) { grid-column: 1 / -1; }
.configured-channel { min-width: 0; border: 1px solid var(--ag-rule); padding: 19px 24px; }
.configured-channel h2 { font-size: 24px; line-height: 31px; }
.configured-channel > p { font-size: 12px; line-height: 19px; opacity: .72; }
.configured-model-mappings { margin-top: 19px; }
.configured-model-mappings summary { cursor: pointer; padding-bottom: 12px; font-size: 13px; font-weight: 600; }
.configured-channel .ag-status { font-size: 12px; border: 1px solid var(--ag-rule); padding: 4px 7px; }
@media(max-width:900px) { .configured-channel-list { grid-template-columns: minmax(0,1fr); } }
@media(max-width:640px) { .configured-channel { padding: 15px 12px; } .configured-channel h2 { font-size: 19px; line-height: 24px; } }
</style>
