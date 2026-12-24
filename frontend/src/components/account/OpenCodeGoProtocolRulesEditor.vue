<template>
  <!-- Which protocol a model speaks, read from the top: number, pattern, first protocol, what it speaks as well, cross. The last line is what is
       left when no rule fits. -->
  <SetSection bare :title="t('admin.accounts.opencodeGo.protocolRules.title')" :style="{ '--rule-extras': Math.max(0, protocolOptions.length - 1) }">
    <div class="ag-sections">
      <div v-for="(row, index) in rows" :key="getRowKey(row)" class="protocol-row">
        <div class="ag-tool-room protocol-rooms">
          <span class="protocol-mark" aria-hidden="true">{{ index + 1 }}</span>
          <input
            v-model="row.pattern"
            type="text"
            class="input"
            :aria-label="t('admin.accounts.opencodeGo.protocolRules.pattern', { number: index + 1 })"
            :placeholder="t('admin.accounts.opencodeGo.protocolRules.patternPlaceholder')"
            :data-testid="`opencode-go-protocol-pattern-${index}`"
          />
          <select
            :value="row.protocol"
            class="input"
            :aria-label="t('admin.accounts.opencodeGo.protocolRules.protocol', { number: index + 1 })"
            :data-testid="`opencode-go-protocol-select-${index}`"
            @change="setPrimaryProtocol(row, ($event.target as HTMLSelectElement).value as CnNativeApiProtocol)"
          >
            <option v-for="option in protocolOptions" :key="option.value" :value="option.value">
              {{ t(`admin.accounts.cnProviders.apiProtocol.${option.labelKey}`) }}
            </option>
          </select>
          <button
            v-for="option in protocolOptions.filter(item => item.value !== row.protocol)"
            :key="option.value"
            type="button"
            class="btn btn-secondary protocol-extra"
            :title="t('admin.accounts.opencodeGo.protocolRules.alsoSupportsHint')"
            :aria-label="`${t('admin.accounts.opencodeGo.protocolRules.alsoSupports')} ${t(`admin.accounts.cnProviders.apiProtocol.${option.labelKey}`)}`"
            :aria-pressed="hasExtraProtocol(row, option.value)"
            :data-testid="`opencode-go-protocol-extra-${index}-${option.value}`"
            @click="toggleExtraProtocol(row, option.value)"
          >
            <span class="ag-check" aria-hidden="true" />
            {{ t(`admin.accounts.cnProviders.apiProtocol.${option.labelKey}`) }}
          </button>
          <button
            type="button"
            class="btn btn-secondary protocol-remove"
            :aria-label="t('admin.accounts.opencodeGo.protocolRules.remove', { number: index + 1 })"
            @click="removeRow(index)"
          >
            <Icon name="x" size="sm" />
          </button>
        </div>
      </div>
      <p class="protocol-fallback" data-testid="opencode-go-protocol-fallback">
        {{ t(`admin.accounts.opencodeGo.protocolRules.${hasModelCatalog ? 'catalogFallback' : 'fallback'}`) }}
      </p>
      <div class="ag-floor">
        <button type="button" class="btn btn-secondary" data-testid="opencode-go-protocol-add-rule" @click="addRow">
          <Icon name="plus" size="sm" aria-hidden="true" />
          {{ t('admin.accounts.opencodeGo.protocolRules.add') }}
        </button>
        <button type="button" class="btn btn-secondary" @click="restoreDefaults">{{ t('admin.accounts.opencodeGo.protocolRules.restoreDefaults') }}</button>
      </div>
    </div>
    <p class="input-hint">{{ t('admin.accounts.opencodeGo.protocolRules.hint') }}</p>
  </SetSection>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import SetSection from '@/components/common/SetSection.vue'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'
import {
  cloneOpenCodeGoProtocolRules,
  defaultProviderProtocolRules,
  providerHasModelCatalog,
  providerNativeProtocols,
  type CnNativeApiProtocol,
  type OpenCodeGoProtocolRule
} from '@/components/account/credentialsBuilder'

// 按模型分流的供应商（OpenCode 与后端新登记的聚合平台）的分流规则编辑器；
// 默认规则与可选协议来自平台清单中该供应商 / 接入模式的 profile。
const props = withDefaults(defineProps<{
  rows: OpenCodeGoProtocolRule[]
  platform?: string
  plan?: string
}>(), {
  platform: 'opencode_go',
  plan: 'go'
})

const emit = defineEmits<{
  (e: 'update:rows', rows: OpenCodeGoProtocolRule[]): void
}>()

const { t } = useI18n()
const getRowKey = createStableObjectKeyResolver<OpenCodeGoProtocolRule>('opencode-go-protocol-rule')

const addRow = () => {
  emit('update:rows', [...props.rows, { pattern: '', protocol: 'chat_completions' }])
}

const removeRow = (index: number) => {
  emit('update:rows', props.rows.filter((_, i) => i !== index))
}

const PROTOCOL_ORDER: Array<{ value: CnNativeApiProtocol; labelKey: string }> = [
  { value: 'chat_completions', labelKey: 'chatCompletions' },
  { value: 'responses', labelKey: 'responses' },
  { value: 'anthropic', labelKey: 'anthropic' }
]

// 仅列出该接入模式提供原生端点的协议；已有规则使用的协议保留，避免编辑时丢值。
const protocolOptions = computed(() => {
  const supported = new Set<CnNativeApiProtocol>(providerNativeProtocols(props.platform, props.plan))
  for (const row of props.rows) {
    supported.add(row.protocol)
    for (const protocol of row.extraProtocols ?? []) supported.add(protocol)
  }
  const options = PROTOCOL_ORDER.filter(option => supported.has(option.value))
  return options.length > 0 ? options : PROTOCOL_ORDER
})

const hasModelCatalog = computed(() => providerHasModelCatalog(props.platform))

// 规则的协议集合：首选协议 + 也支持的协议；入站协议在集合中时同协议直通。
const hasExtraProtocol = (row: OpenCodeGoProtocolRule, protocol: CnNativeApiProtocol) =>
  row.extraProtocols?.includes(protocol) ?? false

const setExtraProtocols = (row: OpenCodeGoProtocolRule, extra: CnNativeApiProtocol[]) => {
  if (extra.length > 0) row.extraProtocols = extra
  else delete row.extraProtocols
}

const toggleExtraProtocol = (row: OpenCodeGoProtocolRule, protocol: CnNativeApiProtocol) => {
  const extra = row.extraProtocols ?? []
  setExtraProtocols(
    row,
    extra.includes(protocol)
      ? extra.filter(item => item !== protocol)
      : PROTOCOL_ORDER.map(option => option.value).filter(value => value === protocol || extra.includes(value))
  )
}

// 切换首选协议：新协议原本就在“也支持”中时只调换顺序（原首选转入“也支持”），
// 否则替换原首选协议。
const setPrimaryProtocol = (row: OpenCodeGoProtocolRule, protocol: CnNativeApiProtocol) => {
  const previous = row.protocol
  if (protocol === previous) return
  const extra = row.extraProtocols ?? []
  row.protocol = protocol
  if (!extra.includes(protocol)) return
  const set = new Set<CnNativeApiProtocol>([...extra.filter(item => item !== protocol), previous])
  setExtraProtocols(row, PROTOCOL_ORDER.map(option => option.value).filter(value => set.has(value)))
}

const restoreDefaults = () => {
  emit('update:rows', cloneOpenCodeGoProtocolRules(defaultProviderProtocolRules(props.platform, props.plan)))
}
</script>

<style scoped>
.protocol-row { container: protocol-row / inline-size; }
:root body .protocol-rooms.ag-tool-room:not(#ag) { grid-template-columns: var(--ag-band) repeat(calc(2 + var(--rule-extras)), minmax(0, 1fr)) var(--ag-band); background: var(--ag-rule); }
.protocol-mark { display: flex; align-items: center; justify-content: center; font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
:root body .protocol-rooms > .input:not(#ag):not(#ag) { padding: 0 12px; font-size: var(--ag-type-caption) !important; text-align: center; text-align-last: center; text-overflow: ellipsis; }
:root body .protocol-rooms > select.input:not(#ag):not(#ag) { padding-inline: 32px; }
:root body .protocol-extra.btn[aria-pressed]:not(#ag):not(#ag) { background: var(--ag-paper) !important; color: var(--ag-ink) !important; font-size: var(--ag-type-caption) !important; font-weight: 400; }
:root body .protocol-extra[aria-pressed='true'] > .ag-check:not(#ag) { background-image: var(--ag-check-on) !important; }
.protocol-fallback { margin: 0; padding: 12px calc(var(--ag-u) * 1.5); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
@container protocol-row (max-width: 48rem) { :root body .protocol-rooms > select.input:not(#ag):not(#ag) { padding-inline: 8px 28px; background-position: right 4px center !important; } }
@container protocol-row (max-width: 40rem) {
  :root body .protocol-rooms.ag-tool-room:not(#ag) { grid-auto-flow: row; grid-template-columns: var(--ag-band) repeat(2, minmax(0, 1fr)) var(--ag-band); }
  :root body .protocol-rooms > .protocol-mark:not(#ag):not(#ag) { grid-area: 1 / 1 / 4 / 2 !important; }
  :root body .protocol-rooms > .protocol-remove:not(#ag):not(#ag) { grid-area: 1 / 4 / 4 / 5 !important; height: 100% !important; }
  :root body .protocol-rooms > .input:not(#ag):not(#ag) { grid-column: 2 / 4 !important; }
  :root body .protocol-rooms > .protocol-extra:last-of-type:not(#ag):not(#ag) { grid-column: auto !important; }
}
</style>
