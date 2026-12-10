<template>
  <details class="price-visibility" data-testid="provider-pricing-controls">
    <summary><span>{{ zh ? '供应商报价展示' : 'Provider price visibility' }}</span><small>{{ loading ? (zh ? '读取中…' : 'Loading…') : zh ? '管理员 · 服务端设置' : 'Admin · server settings' }}</small></summary>
    <div class="price-visibility-body">
      <p>{{ zh ? '控制模型广场与模型分组中的价格展示。关闭后保留模型名称与调用权限，隐藏报价；不会修改渠道单价或计费。' : 'Control price disclosure in the model plaza and groups. Hiding quotes keeps model names and access unchanged, without changing billing.' }}</p>
      <p v-if="error" role="alert">{{ zh ? '设置未能读取或保存，请重试。当前显示的是上次确认的状态。' : 'Settings could not be read or saved. The last confirmed state is retained.' }} <button class="btn btn-secondary" @click="load">{{ zh ? '重试' : 'Retry' }}</button></p>
      <div class="price-visibility-providers">
        <div v-for="provider in providers" :key="provider.id" class="price-visibility-provider">
          <span>{{ platformLabel(provider.id) }}</span>
          <button type="button" role="switch" :aria-checked="!policy.hidden_providers.includes(provider.id)" :aria-label="`${platformLabel(provider.id)} ${zh ? '展示报价' : 'show prices'}`" :disabled="saving || loading" @click="toggle(provider.id)">
            {{ !policy.hidden_providers.includes(provider.id) ? (zh ? '报价已展示' : 'Prices visible') : (zh ? '报价已隐藏' : 'Prices hidden') }}
          </button>
        </div>
      </div>
      <p v-if="policy.updated_at" class="price-visibility-saved" role="status">{{ zh ? '上次保存' : 'Last saved' }} {{ new Date(policy.updated_at).toLocaleString(locale) }}</p>
    </div>
  </details>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { platformLabel } from '@/utils/platformColors'
import { getPricingVisibility, setPricingVisibility, type PricingVisibility } from './api'
const emit = defineEmits<{ changed: [] }>()
const { locale } = useI18n()
const zh = computed(() => locale.value.startsWith('zh'))
const policy = ref<PricingVisibility>({ hidden_providers: [] })
const providers = ref<Array<{ id: string; visible: boolean }>>([])
const loading = ref(false)
const saving = ref(false)
const error = ref(false)
async function load() {
  loading.value = true
  try { const data = await getPricingVisibility(); if (!Array.isArray(data.providers) || !Array.isArray(data.policy?.hidden_providers)) throw new Error('Invalid visibility response'); policy.value = data.policy; providers.value = data.providers; error.value = false }
  catch { error.value = true }
  finally { loading.value = false }
}
async function toggle(provider: string) {
  if (saving.value || loading.value) return
  saving.value = true
  try { const saved = await setPricingVisibility(provider, policy.value.hidden_providers.includes(provider)); if (!Array.isArray(saved?.hidden_providers)) throw new Error('Invalid visibility response'); policy.value = saved; error.value = false; emit('changed') }
  catch { error.value = true }
  finally { saving.value = false }
}
onMounted(load)
</script>
<style scoped>
.price-visibility { border: 1px solid var(--ag-rule); min-width: 0; }
.price-visibility summary { display: flex; flex-wrap: wrap; gap: 7px 19px; justify-content: space-between; padding: 15px 19px; cursor: pointer; font-size: 15px; font-weight: 600; }
.price-visibility summary::before { content: '+'; margin-right: 5px; }
.price-visibility[open] summary::before { content: '−'; }
.price-visibility summary small { margin-left: auto; font-size: 11px; font-weight: 400; opacity: .72; }
.price-visibility-body { border-top: 1px solid var(--ag-rule); padding: 19px; }
.price-visibility-body > p { max-width: 85ch; font-size: 12px; line-height: 19px; margin-bottom: 15px; }
.price-visibility-providers { display: grid; grid-template-columns: repeat(auto-fit,minmax(min(100%,260px),1fr)); gap: 0 24px; }
.price-visibility-provider { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px 0; border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share, 18%), transparent); font-size: 13px; min-width: 0; }
.price-visibility-provider button { font-size: 12px; padding: 7px 9px; border: 1px solid var(--ag-rule); white-space: nowrap; }
.price-visibility-provider button[aria-checked=true] { background: var(--ag-ink); color: var(--ag-paper); }
.price-visibility-provider button:disabled { opacity: .5; }
.price-visibility-saved { margin-top: 15px; margin-bottom: 0 !important; opacity: .72; }
</style>
