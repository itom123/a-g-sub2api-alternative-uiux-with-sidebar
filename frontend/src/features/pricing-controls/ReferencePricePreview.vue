<template>
  <!-- The button is one room of the price card's band, what it finds a room below: both are cells of the card's own grid. -->
  <button
    type="button"
    class="reference-button"
    :disabled="entry.models.length !== 1 || loading"
    :aria-label="zh ? '更新参考价' : 'Update from reference'"
    :title="entry.models.length > 1 ? (zh ? '多模型共价条目请先拆分，再按模型更新。' : 'Split shared-price entries before updating individual models.') : zh ? '更新参考价' : 'Update from reference'"
    :aria-busy="loading || undefined"
    @click="preview"
  >
    <Icon name="refresh" size="sm" :class="{ 'animate-spin': loading }" aria-hidden="true" />
  </button>
  <section v-if="opened" class="reference-preview" data-testid="reference-price-preview" :aria-label="zh ? '参考价更新预览' : 'Reference price preview'">
    <!-- On their way: a pale line in the height of the row of prices. -->
    <p v-if="loading" class="reference-waiting" role="status"><span class="sr-only">{{ zh ? '读取中…' : 'Loading…' }}</span><span class="ag-waiting" aria-hidden="true" /></p>
    <p v-else-if="error" role="alert">{{ zh ? '未能读取参考价，请重试。草稿未更改。' : 'Could not load reference prices. The draft is unchanged.' }}</p>
    <p v-else-if="!changes.length">{{ zh ? '没有可应用的新基础价格。' : 'No updated base prices to apply.' }}</p>
    <dl v-else class="reference-changes" :style="{ '--rooms': changes.length > 7 ? 4 : changes.length }">
      <div v-for="change in changes" :key="change.key"><dt>{{ names[change.key] ?? change.key }}</dt><dd>{{ shown(entry[change.key]) }} <span aria-hidden="true">→</span> <strong>{{ shown(change.value) }}</strong></dd></div>
    </dl>
    <p v-if="reference && !loading && !error" class="reference-note">
      <span>{{ currencyRate ? '¥' : 'USD' }}/{{ entry.billing_mode === 'token' ? 'MTok' : zh ? '张' : 'image' }}</span>
      <span v-if="reference.source_updated_at">{{ zh ? '目录更新于' : 'Catalog updated' }} {{ new Date(reference.source_updated_at).toLocaleString(locale) }}</span>
      <span>{{ zh ? '应用后成为固定价，不再跟随目录；未列出的价格、阶梯、时段与倍率不变' : 'Applied prices stay fixed and stop following the catalog. Prices not listed, tiers, schedules and multipliers do not change' }}</span>
    </p>
    <div class="ag-floor">
      <button type="button" class="btn btn-secondary" @click="opened = false">{{ zh ? '关闭预览' : 'Close preview' }}</button>
      <button v-if="changes.length" type="button" class="btn btn-primary" :disabled="error" @click="apply">{{ zh ? '应用到草稿' : 'Apply to draft' }}</button>
    </div>
  </section>
  <p v-if="applied" class="reference-applied" role="status">{{ zh ? '已应用到草稿，请保存渠道。' : 'Applied to draft. Save the channel to publish.' }}</p>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { getModelDefaultPricing, type ModelDefaultPricing } from '@/api/admin/channels'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import { currencyRate, toCny } from '@/utils/currency'
import { referencePricePatch } from './referenceImport'
// The card says how it names its fields, so that a price has one name; both show yuan, the draft stays in dollars.
const props = defineProps<{ entry: PricingFormEntry; labels?: Record<string, string> }>()
const emit = defineEmits<{ update: [entry: PricingFormEntry] }>()
const { locale } = useI18n()
const zh = computed(() => locale.value.startsWith('zh'))
const loading = ref(false), opened = ref(false), error = ref(false), applied = ref(false)
const reference = ref<ModelDefaultPricing | null>(null)
let generation = 0
const names = computed<Record<string, string>>(() => ({ ...(zh.value ? { input_price: '输入', output_price: '输出', cache_write_price: '缓存写入 5m', cache_write_1h_price: '缓存写入 1h', cache_write_12h_price: '缓存写入 12h', cache_read_price: '缓存读取', image_input_price: '图片输入', image_output_price: '图片输出', per_request_price: '每张图片' } : { input_price: 'Input', output_price: 'Output', cache_write_price: 'Cache write 5m', cache_write_1h_price: 'Cache write 1h', cache_write_12h_price: 'Cache write 12h', cache_read_price: 'Cache read', image_input_price: 'Image input', image_output_price: 'Image output', per_request_price: 'Per image' }), ...props.labels }))
const shown = (usd: unknown) => usd == null || usd === '' ? '—' : currencyRate.value ? Number(toCny(Number(usd)).toPrecision(12)) : Number(usd)
const patch = computed(() => reference.value ? referencePricePatch(props.entry, reference.value) : {})
const changes = computed(() => Object.entries(patch.value).filter(([key,value]) => props.entry[key as keyof PricingFormEntry] == null || Number(props.entry[key as keyof PricingFormEntry]) !== value).map(([key,value]) => ({key: key as keyof PricingFormEntry, value})))
watch(() => JSON.stringify([props.entry.models, props.entry.billing_mode]), () => { generation++; opened.value = false; reference.value = null; loading.value = false; applied.value = false })
async function preview() {
  if (props.entry.models.length !== 1) return
  const id = ++generation
  opened.value = true; loading.value = true; error.value = false; applied.value = false; reference.value = null
  try { const result = await getModelDefaultPricing(props.entry.models[0]); if (id === generation) reference.value = result }
  catch { if (id === generation) error.value = true }
  finally { if (id === generation) loading.value = false }
}
function apply() {
  if (!reference.value || !changes.value.length || error.value || loading.value) return
  emit('update', { ...props.entry, ...patch.value })
  opened.value = false; applied.value = true
}
</script>
<style scoped>
:root body .reference-button:hover:not(:disabled):not(#ag) { background: var(--ag-hover) !important; }
:root body .reference-button:focus-visible:not(#ag) { outline-offset: calc(-2 * var(--ag-focus)); }
:root body .reference-button:disabled:not(#ag) { opacity: 1 !important; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-off-share), transparent) !important; }
/* Right under the band, before the card's own body. */
.reference-preview, .reference-applied { order: 1; grid-column: 1 / -1; }
.reference-preview { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-wall); background: var(--ag-wall); }
:root body .reference-preview > p:not(#ag), :root body .reference-applied:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-06); background: var(--ag-paper); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
:root body .reference-preview > .reference-waiting:not(#ag) { display: grid; align-items: center; min-height: var(--ag-row-list-tall); }
:root body .reference-preview > .reference-note:not(#ag), :root body .reference-applied:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
/* Each part breaks as a whole; the dot ends the part it closes. */
:root body .reference-preview > .reference-note:not(#ag) { display: flex; flex-wrap: wrap; justify-content: center; gap: 0 1ch; }
.reference-note > span:not(:last-child)::after { content: ' ·'; }
:root body .reference-preview > [role='alert']:not(#ag) { color: var(--ag-crit-ink) !important; }
.reference-changes { display: grid; grid-template-columns: repeat(var(--rooms), minmax(0, 1fr)); gap: var(--ag-gap-wall); margin: 0; }
.reference-changes > div { display: grid; align-content: center; justify-items: center; gap: var(--ag-space-02); min-height: var(--ag-row-list-tall); padding: var(--ag-space-03); background: var(--ag-paper); text-align: center; }
:root body .reference-changes dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-2-share), transparent) !important; }
:root body .reference-changes dd:not(#ag) { margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); font-variant-numeric: tabular-nums; }
@media (max-width: 767px) { .reference-changes { display: flex; flex-wrap: wrap; } .reference-changes > div { flex: 1 1 calc(50% - 1px); } }
</style>
