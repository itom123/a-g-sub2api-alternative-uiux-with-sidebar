<template>
  <!-- Which protocol a model speaks, read from the top: number, pattern, first protocol, what it speaks as well, cross, as free fields 8px
       apart. The last line is what is left when no rule fits. -->
  <SetSection bare :title="t('admin.accounts.opencodeGo.protocolRules.title')" :style="{ '--rule-extras': Math.max(0, protocolOptions.length - 1) }">
    <div class="ag-sections">
      <div class="protocol-list">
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
      </div>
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
.protocol-list { container: protocol-list / inline-size; display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--ag-gap-set); padding: 0 var(--ag-pad-room) var(--ag-space-05); }
.protocol-row { container: protocol-row / inline-size; }
:root body .protocol-rooms.ag-tool-room:not(#ag) { grid-template-columns: var(--ag-control) repeat(calc(2 + var(--rule-extras)), minmax(0, 1fr)) var(--ag-control); }
.protocol-mark { display: flex; align-items: center; justify-content: center; font-size: var(--ag-type-caption); font-variant-numeric: tabular-nums; }
:root body .protocol-rooms > .input:not(#ag):not(#ag) { text-overflow: ellipsis; }
:root body .protocol-extra.btn[aria-pressed]:not(#ag):not(#ag) { background: var(--ag-paper) !important; color: var(--ag-ink) !important; font-weight: 400; white-space: nowrap; }
/* Four fields in one line are a dense row: captions, so that no protocol's name breaks or loses its end. */
@container protocol-row (min-width: 40.01rem) {
  :root body .protocol-rooms > .input:not(#ag):not(#ag) { padding-inline: var(--ag-space-04); font-size: var(--ag-type-caption) !important; }
  :root body .protocol-rooms > select.input:not(#ag):not(#ag):not(#ag) { padding-inline: var(--ag-space-03) var(--ag-space-06); background-position: right var(--ag-space-02) center !important; }
  :root body .protocol-extra.btn[aria-pressed]:not(#ag):not(#ag) { font-size: var(--ag-type-caption) !important; }
}
:root body .protocol-extra[aria-pressed='true'] > .ag-check:not(#ag) { background-image: var(--ag-check-on) !important; }
.protocol-fallback { margin: 0; padding-top: var(--ag-space-03); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }
/* On a narrow list a rule is a column of fields: the rules then stand 16px apart. */
@container protocol-list (max-width: 40rem) { .protocol-row + .protocol-row { padding-top: var(--ag-space-03); } }
@container protocol-row (max-width: 40rem) {
  :root body .protocol-rooms.ag-tool-room:not(#ag) { grid-auto-flow: row; grid-template-columns: var(--ag-control) repeat(2, minmax(0, 1fr)) var(--ag-control); }
  :root body .protocol-rooms > .protocol-mark:not(#ag):not(#ag) { grid-area: 1 / 1 / span calc(2 + var(--rule-extras)) / 2 !important; }
  :root body .protocol-rooms > .protocol-remove:not(#ag):not(#ag) { grid-area: 1 / 4 / span calc(2 + var(--rule-extras)) / 5 !important; height: 100% !important; }
  :root body .protocol-rooms > :is(.input, .protocol-extra):not(#ag):not(#ag):not(#ag) { grid-column: 2 / 4 !important; }
  :root body .protocol-rooms > .protocol-extra:not(#ag):not(#ag) { justify-content: flex-start; padding-inline: var(--ag-pad-x) !important; font-size: var(--ag-type-reading) !important; }
}
</style>
