<template>
  <AppLayout>
    <div class="town-oversight">
      <header class="account-section-head">
        <div><h1 class="account-section-title">{{ t('town.oversight.title') }}</h1><p>{{ t('town.oversight.description') }}</p></div>
        <button class="btn btn-secondary" :disabled="loading" @click="refresh">{{ t('town.oversight.refresh') }}</button>
      </header>
      <p v-if="error" role="alert">{{ t('town.oversight.failed') }}</p>
      <div class="town-oversight-grid">
        <section class="card account-card town-oversight-list" :aria-label="t('town.oversight.customers')" :aria-busy="loading">
          <form class="town-oversight-search" @submit.prevent="search">
            <label for="town-search">{{ t('town.oversight.search') }}</label>
            <input id="town-search" v-model="query" class="input" maxlength="160" type="search" />
            <button class="btn btn-secondary" :disabled="loading">{{ t('town.oversight.search') }}</button>
          </form>
          <p v-if="result && !result.enabled">{{ t('town.oversight.disabled') }}</p>
          <p v-else-if="result && !result.items.length">{{ t('town.oversight.empty') }}</p>
          <ul v-else class="town-oversight-rows">
            <li v-for="item in result?.items ?? []" :key="item.userId">
              <button type="button" :aria-pressed="selected?.userId === item.userId" @click="inspect(item)">
                <strong>{{ item.name || t('town.oversight.unfounded') }}</strong>
                <span class="town-oversight-email">{{ item.email }}</span>
                <span>{{ t('town.growth.points', { amount: pointsText(item.points, locale), unit: t('town.unit') }) }}</span>
                <span>{{ t('town.oversight.homes', { count: item.summary?.homes ?? 0 }) }} · {{ t(`town.status.${item.condition}`) }}</span>
                <span v-if="item.prosperity">{{ t(`town.prosperity.stages.${item.prosperity.stage}`) }} · {{ t('town.prosperity.weeks', { count: item.prosperity.qualifyingWeeks }) }}</span>
              </button>
            </li>
          </ul>
          <footer v-if="result" class="town-oversight-pager">
            <button class="btn btn-secondary" :disabled="loading || page <= 1" @click="changePage(-1)">{{ t('town.oversight.previous') }}</button>
            <span>{{ page }} / {{ pages }}</span>
            <button class="btn btn-secondary" :disabled="loading || page >= pages" @click="changePage(1)">{{ t('town.oversight.next') }}</button>
          </footer>
        </section>
        <section class="card account-card town-oversight-inspection" :aria-busy="inspecting">
          <template v-if="selected">
            <header><h2>{{ selected.name || t('town.oversight.unfounded') }}</h2><p class="town-oversight-email">{{ selected.email }}</p><p>{{ t('town.oversight.readOnly') }}</p></header>
            <p v-if="inspectionError" role="alert">{{ t('town.oversight.failed') }}</p>
            <TownViewer v-if="save && town" :key="selected.userId" :save="save" :weather="town.weather?.today" :locale="locale" :label="town.name || t('town.oversight.unfounded')" />
            <p v-else>{{ inspecting ? t('town.page.drawing') : t('town.oversight.unfounded') }}</p>
            <dl v-if="town" class="town-oversight-facts">
              <div><dt>{{ t('town.growth.title') }}</dt><dd>{{ pointsText(town.points, locale) }}</dd></div>
              <div><dt>{{ t('town.oversight.homesLabel') }}</dt><dd>{{ town.summary?.homes ?? 0 }}</dd></div>
              <div><dt>{{ t('town.oversight.buildings') }}</dt><dd>{{ town.summary?.buildings ?? 0 }}</dd></div>
              <div><dt>{{ t('town.oversight.state') }}</dt><dd>{{ t(`town.status.${town.condition || 'founding'}`) }}</dd></div>
            </dl>
            <TownProsperity v-if="town?.prosperity" :value="town.prosperity" :locale="String(locale)" />
          </template>
          <p v-else>{{ t('town.oversight.select') }}</p>
        </section>
      </div>
    </div>
  </AppLayout>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppLayout from '@/components/layout/AppLayout.vue'
import TownViewer from '@/components/town/TownViewer.vue'
import TownProsperity from '@/components/town/TownProsperity.vue'
import { getAdminTown, getAdminTowns, getAdminTownSave, type AdminTownEntry, type AdminTownPage, type Town } from '@/api/town'
import { pointsText } from '@/components/town/town'
const { t, locale: language } = useI18n()
const locale = computed<'zh' | 'en'>(() => language.value.startsWith('zh') ? 'zh' : 'en')
const result = ref<AdminTownPage | null>(null), selected = ref<AdminTownEntry | null>(null), town = ref<Town | null>(null)
const save = ref(''), query = ref(''), appliedSearch = ref(''), page = ref(1)
const loading = ref(false), error = ref(false), inspecting = ref(false), inspectionError = ref(false)
const pages = computed(() => Math.max(1, Math.ceil((result.value?.total ?? 0) / 50)))
let listRequest: AbortController | null = null, detailRequest: AbortController | null = null
async function refresh() {
  listRequest?.abort()
  const request = new AbortController(); listRequest = request; loading.value = true; error.value = false
  try {
    const next = await getAdminTowns(page.value, appliedSearch.value, request.signal)
    if (!request.signal.aborted) {
      result.value = next
      if (selected.value) void inspect(selected.value)
    }
  } catch { if (!request.signal.aborted) error.value = true }
  finally { if (!request.signal.aborted) loading.value = false }
}
function search() { appliedSearch.value = query.value.trim(); page.value = 1; void refresh() }
function changePage(delta: number) { page.value = Math.max(1, Math.min(pages.value, page.value + delta)); void refresh() }
async function inspect(item: AdminTownEntry) {
  detailRequest?.abort()
  const request = new AbortController(); detailRequest = request
  selected.value = item; town.value = null; save.value = ''; inspecting.value = true; inspectionError.value = false
  try {
    const next = await getAdminTown(item.userId, request.signal)
    const nextSave = next.ready ? await getAdminTownSave(item.userId, request.signal) : ''
    if (!request.signal.aborted) { town.value = next; save.value = nextSave }
  } catch { if (!request.signal.aborted) inspectionError.value = true }
  finally { if (!request.signal.aborted) inspecting.value = false }
}
onMounted(() => { void refresh() })
onBeforeUnmount(() => { listRequest?.abort(); detailRequest?.abort() })
</script>

<style scoped>
.town-oversight { display: grid; gap: 24px; }
.town-oversight-grid { display: grid; grid-template-columns: minmax(250px, .382fr) minmax(0, .618fr); gap: 24px; }
.town-oversight-list,.town-oversight-inspection { min-width: 0; padding: 20px; }
.town-oversight-search { display: grid; gap: 8px; }
.town-oversight-rows { display: grid; margin: 20px 0; max-height: 700px; overflow: auto; list-style: none; padding: 0; }
.town-oversight-rows button { display: grid; gap: 5px; width: 100%; padding: 16px 8px; text-align: left; border-bottom: 1px solid var(--border-color, #aaa); }
.town-oversight-rows button[aria-pressed="true"] { box-shadow: inset 3px 0 currentColor; padding-left: 16px; }
.town-oversight-email { overflow-wrap: anywhere; font-size: .85rem; }
.town-oversight-pager { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.town-oversight-facts { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 20px; margin-top: 20px; }
.town-oversight-facts dd { font-size: 1.5rem; }
.town-oversight-inspection :deep(.ag-town-stage) { min-height: 440px; margin-top: 20px; }
@media(max-width: 900px) { .town-oversight-grid { grid-template-columns: minmax(0,1fr); }.town-oversight-rows { max-height: 350px; }.town-oversight-inspection :deep(.ag-town-stage) { min-height: 320px; } }
</style>
