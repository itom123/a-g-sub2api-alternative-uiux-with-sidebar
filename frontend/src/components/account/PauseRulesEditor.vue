<template>
  <div class="border-t border-gray-200 pt-4 dark:border-dark-600 space-y-4">
    <div class="mb-3 flex items-center justify-between">
      <div>
        <label :for="`${fieldId}-switch-temp-unsched-enabled`" class="input-label mb-0">
          {{ t('admin.accounts.tempUnschedulable.title') }}
        </label>
        <p :id="`${fieldId}-hint`" class="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {{ t('admin.accounts.tempUnschedulable.hint') }}
        </p>
      </div>
      <Toggle
        :id="`${fieldId}-switch-temp-unsched-enabled`"
        v-model="enabled"
        :aria-describedby="`${fieldId}-hint`"
        :aria-label="t('admin.accounts.tempUnschedulable.title')"
      />
    </div>

    <div v-if="enabled" class="rule-settings space-y-3">
      <p v-if="rules.length > 1" class="input-hint">{{ t('admin.accounts.tempUnschedulable.notice') }}</p>

      <div class="preset-grid">
        <button
          v-for="preset in presets"
          :key="preset.rule.error_code"
          type="button"
          class="btn btn-secondary"
          @click="addRule(preset.rule)"
        >
          <Icon name="plus" size="sm" />
          {{ preset.label }}
        </button>
      </div>

      <div v-if="rules.length > 0" class="space-y-3">
        <div
          v-for="(rule, index) in rules"
          :key="ruleKey(rule)"
          class="rule-block"
          :id="`${fieldId}-rule-${index}`"
          tabindex="-1"
          role="group"
          :aria-label="t('admin.accounts.tempUnschedulable.ruleIndex', { index: index + 1 })"
        >
          <div class="mb-2 flex items-center justify-between">
            <span class="text-xs font-medium text-gray-500 dark:text-gray-400">
              {{ t('admin.accounts.tempUnschedulable.ruleIndex', { index: index + 1 }) }}
            </span>
            <div class="flex items-center gap-1">
              <button
                :aria-label="t('common.moveItemUp', { index: index + 1 })"
                type="button"
                :disabled="index === 0"
                @click="moveRule(index, -1)"
                class="btn btn-icon btn-sm"
              >
                <Icon name="chevronUp" size="sm" />
              </button>
              <button
                :aria-label="t('common.moveItemDown', { index: index + 1 })"
                type="button"
                :disabled="index === rules.length - 1"
                @click="moveRule(index, 1)"
                class="btn btn-icon btn-sm"
              >
                <Icon name="chevronDown" size="sm" />
              </button>
              <button
                :aria-label="t('admin.accounts.tempUnschedulable.removeRule', { index: index + 1 })"
                type="button"
                @click="removeRule(index)"
                class="btn btn-icon btn-sm"
              >
                <Icon name="trash" size="sm" />
              </button>
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label :for="`${fieldId}-rule-error-code-${index}`" class="input-label">
                {{ t('admin.accounts.tempUnschedulable.errorCode') }}
              </label>
              <input
                :id="`${fieldId}-rule-error-code-${index}`"
                v-model.number="rule.error_code"
                type="number"
                min="100"
                max="599"
                class="input"
                :placeholder="t('admin.accounts.tempUnschedulable.errorCodePlaceholder')"
              />
            </div>
            <div>
              <label :for="`${fieldId}-rule-duration-minutes-${index}`" class="input-label">
                {{ t('admin.accounts.tempUnschedulable.durationMinutes') }}
              </label>
              <input
                :id="`${fieldId}-rule-duration-minutes-${index}`"
                v-model.number="rule.duration_minutes"
                type="number"
                min="1"
                class="input"
                :placeholder="t('admin.accounts.tempUnschedulable.durationPlaceholder')"
              />
            </div>
            <div class="sm:col-span-2">
              <span :id="`${fieldId}-rule-scope-label-${index}`" class="input-label">
                {{ t('admin.accounts.tempUnschedulable.scope') }}
              </span>
              <div
                role="radiogroup"
                :aria-labelledby="`${fieldId}-rule-scope-label-${index}`"
                :aria-describedby="`${fieldId}-rule-scope-hint-${index}`"
                class="ag-choice-grid"
                @keydown="navigateOptions"
              >
                <ChoiceButton
                  v-for="option in scopes"
                  :key="option.value"
                  radio
                  :selected="rule.scope === option.value"
                  :label="option.label"
                  :detail="option.description"
                  :data-testid="`temp-unsched-scope-${option.value}`"
                  @click="rule.scope = option.value"
                />
              </div>
              <p :id="`${fieldId}-rule-scope-hint-${index}`" class="input-hint">{{ t('admin.accounts.tempUnschedulable.scopeHint') }}</p>
            </div>
            <div class="sm:col-span-2">
              <label :for="`${fieldId}-rule-keywords-${index}`" class="input-label">
                {{ t('admin.accounts.tempUnschedulable.keywords') }}
              </label>
              <input
                :id="`${fieldId}-rule-keywords-${index}`"
                v-model="rule.keywords"
                type="text"
                class="input"
                :placeholder="t('admin.accounts.tempUnschedulable.keywordsPlaceholder')"
              />
              <p class="input-hint">{{ t('admin.accounts.tempUnschedulable.keywordsHint') }}</p>
            </div>
            <div class="sm:col-span-2">
              <label :for="`${fieldId}-rule-description-${index}`" class="input-label">
                {{ t('admin.accounts.tempUnschedulable.description') }}
              </label>
              <input
                :id="`${fieldId}-rule-description-${index}`"
                v-model="rule.description"
                type="text"
                class="input"
                :placeholder="t('admin.accounts.tempUnschedulable.descriptionPlaceholder')"
              />
            </div>
          </div>
        </div>
      </div>

      <button
        type="button"
        :id="`${fieldId}-add`"
        @click="addRule()"
        class="btn btn-secondary w-full"
      >
        <Icon name="plus" size="sm" />
        {{ t('admin.accounts.tempUnschedulable.addRule') }}
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'
import type { TempUnschedulableScope } from '@/types'
import { navigateOptions } from '@/utils/optionNavigation'
import { createStableObjectKeyResolver } from '@/utils/stableObjectKey'

export interface TempUnschedRuleForm {
  error_code: number | null
  keywords: string
  duration_minutes: number | null
  description: string
  // 作用范围：account 暂停整个账号，model 只冷却本次请求的模型。
  scope: TempUnschedulableScope
}

const enabled = defineModel<boolean>('enabled', { required: true })
const rules = defineModel<TempUnschedRuleForm[]>('rules', { required: true })
const { t } = useI18n()
const fieldId = useId()
const ruleKey = createStableObjectKeyResolver<TempUnschedRuleForm>('pause-rule')

const scopes = computed<Array<{ value: TempUnschedulableScope; label: string; description: string }>>(() => [
  {
    value: 'model',
    label: t('admin.accounts.tempUnschedulable.scopeModel'),
    description: t('admin.accounts.tempUnschedulable.scopeModelDesc')
  },
  {
    value: 'account',
    label: t('admin.accounts.tempUnschedulable.scopeAccount'),
    description: t('admin.accounts.tempUnschedulable.scopeAccountDesc')
  }
])

const presets = computed(() => [
  {
    label: t('admin.accounts.tempUnschedulable.presets.overloadLabel'),
    rule: {
      error_code: 529,
      keywords: 'overloaded, too many',
      duration_minutes: 60,
      description: t('admin.accounts.tempUnschedulable.presets.overloadDesc'),
      scope: 'model' as const
    }
  },
  {
    label: t('admin.accounts.tempUnschedulable.presets.rateLimitLabel'),
    rule: {
      error_code: 429,
      keywords: 'rate limit, too many requests',
      duration_minutes: 10,
      description: t('admin.accounts.tempUnschedulable.presets.rateLimitDesc'),
      scope: 'model' as const
    }
  },
  {
    label: t('admin.accounts.tempUnschedulable.presets.unavailableLabel'),
    rule: {
      error_code: 503,
      keywords: 'unavailable, maintenance',
      duration_minutes: 30,
      description: t('admin.accounts.tempUnschedulable.presets.unavailableDesc'),
      scope: 'model' as const
    }
  }
])

// The order controls priority. Keep the next keyboard action in this group.
function focusRule(index: number) {
  void nextTick(() => {
    const suffix = index < 0 ? '-add' : '-rule-' + index
    document.getElementById(fieldId + suffix)?.focus()
  })
}

function addRule(preset?: TempUnschedRuleForm) {
  const index = rules.value.length
  const rule: TempUnschedRuleForm = preset ? { ...preset } : {
    error_code: null,
    keywords: '',
    duration_minutes: 30,
    description: '',
    scope: 'model'
  }
  rules.value = [...rules.value, rule]
  focusRule(index)
}

function removeRule(index: number) {
  const remaining = rules.value.filter((_, i) => index !== i)
  rules.value = remaining
  focusRule(Math.min(index, remaining.length - 1))
}

function moveRule(index: number, direction: number) {
  const target = index + direction
  if (target < 0 || target >= rules.value.length) return
  const items = rules.value.slice()
  const [item] = items.splice(index, 1)
  items.splice(target, 0, item)
  rules.value = items
  focusRule(target)
}
</script>

<style scoped>
.rule-settings { container: pause-rules / inline-size; }
.preset-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 8px;
}
@container pause-rules (min-width: 34rem) {
  .preset-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
.rule-block:focus-visible {
  outline: 1px dashed var(--ag-ink);
  outline-offset: 4px;
}
.rule-block {
  border-top: 1px solid color-mix(in srgb, currentColor var(--ag-rule-soft-share), transparent);
  padding-top: 12px;
}
</style>
