<template>
  <!-- One text in several languages: the field keeps its place, the menu at the end of its label says which version it holds. -->
  <div class="i18n-field">
    <div class="i18n-field-head">
      <label :for="`${fieldId}-control-ref`" class="input-label">{{ label }} <span v-if="optional" class="ag-label-mark">{{ t('common.optional') }}</span></label>
      <div ref="menuRef" class="i18n-field-menu" @keydown.esc="closeOnEscape">
        <button type="button" data-testid="group-i18n-menu" :data-active="activeLocale || undefined" :aria-expanded="menuOpen" @click="menuOpen = !menuOpen">
          <Icon name="globe" size="xs" aria-hidden="true" />
          <span>{{ activeLabel }}</span>
          <Icon name="chevronDown" size="xs" aria-hidden="true" :class="{ 'rotate-180': menuOpen }" />
        </button>
        <div v-if="menuOpen" class="i18n-field-list">
          <button v-for="option in options" :key="option.code" type="button" :data-locale="option.code || 'default'" :data-active="option.active || undefined" @click="selectLocale(option.code)">
            <span>{{ option.label }}</span>
            <Icon v-if="option.active" name="check" size="sm" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
    <textarea
      v-if="multiline"
      :id="`${fieldId}-control-ref`"
      v-bind="$attrs"
      ref="controlRef"
      class="input"
      :value="currentValue"
      :required="required && !activeLocale"
      :placeholder="currentPlaceholder"
      @input="onInput"
    ></textarea>
    <input
      v-else
      :id="`${fieldId}-control-ref`"
      v-bind="$attrs"
      ref="controlRef"
      type="text"
      class="input"
      :value="currentValue"
      :required="required && !activeLocale"
      :placeholder="currentPlaceholder"
      @input="onInput"
    />
  </div>
</template>

<script setup lang="ts">
import { useId, computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import Icon from '@/components/icons/Icon.vue'
import { availableLocales } from '@/i18n'
import type { GroupI18n } from '@/types'

const fieldId = useId()

// 透传的属性（rows、data-testid 等）落在输入控件上，而不是外层容器
defineOptions({ inheritAttrs: false })

const props = withDefaults(
  defineProps<{
    label: string
    /** 默认内容，即分组自身的 name / description */
    modelValue: string
    /** 全部语言的译文；本组件只读写其中的 field 字段 */
    i18n: GroupI18n
    field: 'name' | 'description'
    multiline?: boolean
    /** 仅约束默认内容，译文始终可留空 */
    required?: boolean
    optional?: boolean
    placeholder?: string
  }>(),
  { multiline: false, required: false, optional: false, placeholder: '' }
)

const emit = defineEmits<{
  'update:modelValue': [value: string]
  'update:i18n': [value: GroupI18n]
}>()

const { t } = useI18n()

// 输入控件当前编辑的版本：空串为默认内容，其余为界面语言代码
const activeLocale = ref('')

const options = computed(() => [
  {
    code: '',
    label: t('admin.groups.i18nField.default'),
    active: activeLocale.value === ''
  },
  ...availableLocales.map((locale) => ({
    code: locale.code as string,
    label: t(
      props.i18n[locale.code]?.[props.field]
        ? 'admin.groups.i18nField.edit'
        : 'admin.groups.i18nField.add',
      { language: locale.name }
    ),
    active: activeLocale.value === locale.code
  }))
])

const activeLocaleName = computed(
  () => availableLocales.find((locale) => locale.code === activeLocale.value)?.name ?? ''
)

const activeLabel = computed(
  () => activeLocaleName.value || t('admin.groups.i18nField.default')
)

const currentValue = computed(() =>
  activeLocale.value ? (props.i18n[activeLocale.value]?.[props.field] ?? '') : props.modelValue
)

const currentPlaceholder = computed(() =>
  activeLocale.value
    ? t('admin.groups.i18nField.placeholder', { language: activeLocaleName.value })
    : props.placeholder
)

// Escape closes the menu, not the dialog around it.
function closeOnEscape(event: KeyboardEvent) {
  if (!menuOpen.value) return
  event.preventDefault()
  event.stopPropagation()
  menuOpen.value = false
  menuRef.value?.querySelector('button')?.focus()
}

function onInput(event: Event) {
  const value = (event.target as HTMLInputElement | HTMLTextAreaElement).value
  if (!activeLocale.value) {
    emit('update:modelValue', value)
    return
  }
  emit('update:i18n', {
    ...props.i18n,
    [activeLocale.value]: { ...props.i18n[activeLocale.value], [props.field]: value }
  })
}

const controlRef = ref<HTMLInputElement | HTMLTextAreaElement | null>(null)

async function selectLocale(code: string) {
  menuOpen.value = false
  activeLocale.value = code
  await nextTick()
  controlRef.value?.focus()
}

const menuOpen = ref(false)
const menuRef = ref<HTMLElement | null>(null)

function handleClickOutside(event: MouseEvent) {
  if (menuRef.value && !menuRef.value.contains(event.target as Node)) {
    menuOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', handleClickOutside)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleClickOutside)
})
</script>

<style scoped>
/* The menu takes no height of its own: this label stands on the same line as its neighbour's. */
.i18n-field-head { position: relative; }
.i18n-field-menu { position: absolute; top: -4px; right: 0; }
.i18n-field-menu > button { display: inline-flex; align-items: center; gap: var(--ag-space-03); height: 32px; padding: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
.i18n-field-menu > button:hover > span { text-decoration: underline; text-underline-offset: 4px; }
.i18n-field-menu > button[data-active] { font-weight: 600; }
.i18n-field-list { position: absolute; z-index: 40; top: calc(100% + 4px); right: 0; width: max-content; min-width: 176px; border: 1px solid var(--ag-rule); background: var(--ag-paper); }
.i18n-field-list > button { display: flex; align-items: center; justify-content: space-between; gap: var(--ag-space-05); width: 100%; min-height: var(--ag-control); padding: var(--ag-space-03) var(--ag-space-05); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: left; white-space: nowrap; }
.i18n-field-list > button[data-active] { font-weight: 600; }
:root body .i18n-field-list > button:is(:hover, :focus-visible):not(#ag) { outline: 0 !important; background: var(--ag-paper-2) !important; }
</style>
