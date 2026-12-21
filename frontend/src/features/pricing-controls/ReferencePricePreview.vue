<template>
  <div class="reference-maintenance">
    <button type="button" class="btn btn-secondary btn-sm" :disabled="entry.models.length !== 1 || loading" @click="preview">{{ loading ? (zh ? '读取中…' : 'Loading…') : (zh ? '更新参考价' : 'Update from reference') }}</button>
    <small v-if="entry.models.length > 1">{{ zh ? '多模型共价条目请先拆分，再按模型更新。' : 'Split shared-price entries before updating individual models.' }}</small>
    <div v-if="opened" class="reference-preview" data-testid="reference-price-preview">
      <strong>{{ zh ? '参考价更新预览' : 'Reference price preview' }}</strong>
      <p v-if="reference?.source_updated_at">{{ zh ? '目录更新于' : 'Catalog updated' }} {{ new Date(reference.source_updated_at).toLocaleString(locale) }}</p>
      <p>{{ zh ? '读取服务器当前参考目录。以下为 USD／百万 Token（图片按次）；仅更新已知基础价格，保留原有阶梯、分时及倍率。' : 'From the current server reference catalog. USD / million tokens (images per request). Only known base prices change; tiers, schedules and multipliers stay intact.' }}</p>
      <p v-if="error" role="alert">{{ zh ? '未能读取参考价，请重试。草稿未更改。' : 'Could not load reference prices. The draft is unchanged.' }}</p>
      <p v-else-if="!changes.length">{{ zh ? '没有可应用的新基础价格。缺失字段不会覆盖现有价格。' : 'No updated base prices to apply. Missing fields never overwrite existing prices.' }}</p>
      <dl v-else><template v-for="change in changes" :key="change.key"><dt>{{ labels[change.key] ?? change.key }}</dt><dd>{{ entry[change.key] ?? '—' }} <span aria-hidden="true">→</span> <strong>{{ change.value }}</strong></dd></template></dl>
      <p>{{ zh ? '应用只修改当前草稿；保存渠道后生效。保存后为固定覆盖价，不会自动跟随参考目录。' : 'Apply updates the draft only; save the channel to take effect. Saved overrides stay fixed until explicitly updated again.' }}</p>
      <div class="reference-actions"><button type="button" class="btn btn-primary" :disabled="!changes.length || error" @click="apply">{{ zh ? '应用到草稿' : 'Apply to draft' }}</button><button type="button" class="btn btn-secondary" @click="opened = false">{{ zh ? '关闭预览' : 'Close preview' }}</button></div>
    </div>
    <p v-if="applied" role="status">{{ zh ? '已应用到草稿，请保存渠道。' : 'Applied to draft. Save the channel to publish.' }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { getModelDefaultPricing, type ModelDefaultPricing } from '@/api/admin/channels'
import type { PricingFormEntry } from '@/components/admin/channel/types'
import { referencePricePatch } from './referenceImport'
const props = defineProps<{ entry: PricingFormEntry }>()
const emit = defineEmits<{ update: [entry: PricingFormEntry] }>()
const { locale } = useI18n()
const zh = computed(() => locale.value.startsWith('zh'))
const loading = ref(false), opened = ref(false), error = ref(false), applied = ref(false)
const reference = ref<ModelDefaultPricing | null>(null)
let generation = 0
const labels = computed<Record<string, string>>(() => zh.value ? { input_price: '输入', output_price: '输出', cache_write_price: '缓存写入 5m', cache_write_1h_price: '缓存写入 1h', cache_write_12h_price: '缓存写入 12h', cache_read_price: '缓存读取', image_input_price: '图片输入', image_output_price: '图片输出', per_request_price: '每张图片' } : { input_price: 'Input', output_price: 'Output', cache_write_price: 'Cache write 5m', cache_write_1h_price: 'Cache write 1h', cache_write_12h_price: 'Cache write 12h', cache_read_price: 'Cache read', image_input_price: 'Image input', image_output_price: 'Image output', per_request_price: 'Per image' })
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
.reference-maintenance { margin-top: 12px; display: flex; flex-wrap: wrap; align-items: center; gap: 9px; }
.reference-maintenance small { font-size: 11px; line-height: 19px; }
.reference-preview { width: 100%; border: 1px solid var(--ag-rule); background: var(--ag-paper); padding: 15px; }
.reference-preview > p, .reference-maintenance > p { font-size: 12px; line-height: 19px; margin: 9px 0; }
.reference-preview dl { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 9px; font-size: 12px; margin: 15px 0; }
.reference-preview dd { margin: 0; text-align: right; }
.reference-actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 15px; }
</style>
