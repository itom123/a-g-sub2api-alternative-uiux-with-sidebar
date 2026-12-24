<template>
  <SetSection bare :title="t('admin.accounts.tempUnschedulable.title')">
    <template #right>
      <Toggle
        :id="`${fieldId}-switch-temp-unsched-enabled`"
        v-model="enabled"
        compact
        :aria-describedby="`${fieldId}-hint`"
        :aria-label="t('admin.accounts.tempUnschedulable.title')"
      />
      <p :id="`${fieldId}-hint`" class="input-hint">{{ t('admin.accounts.tempUnschedulable.hint') }}</p>
    </template>
    <template v-if="enabled" #default>
      <div class="ag-sections">
        <!-- A rule is a card: its place in the order at the left, its number on the axis, its end at the right. First when, then what. -->
        <section
          v-for="(rule, index) in rules"
          :id="`${fieldId}-rule-${index}`"
          :key="ruleKey(rule)"
          class="ag-section rule-block"
          tabindex="-1"
          role="group"
          :aria-label="t('admin.accounts.tempUnschedulable.ruleIndex', { index: index + 1 })"
        >
          <TitleCard :level="4" :title="t('admin.accounts.tempUnschedulable.ruleIndex', { index: index + 1 })">
            <template #left>
              <template v-if="rules.length > 1">
                <!-- Up and down share the quarter as two rooms. -->
                <div class="ag-tool-room ag-title-mark rule-moves">
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :aria-label="t('common.moveItemUp', { index: index + 1 })"
                    :disabled="index === 0"
                    @click="moveRule(index, -1)"
                  >
                    <Icon name="chevronUp" size="md" />
                  </button>
                  <button
                    type="button"
                    class="btn btn-secondary"
                    :aria-label="t('common.moveItemDown', { index: index + 1 })"
                    :disabled="index === rules.length - 1"
                    @click="moveRule(index, 1)"
                  >
                    <Icon name="chevronDown" size="md" />
                  </button>
                </div>
                <p class="input-hint">{{ t('admin.accounts.tempUnschedulable.notice') }}</p>
              </template>
            </template>
            <template #right>
              <button
                type="button"
                class="btn btn-secondary ag-title-mark"
                :aria-label="t('admin.accounts.tempUnschedulable.removeRule', { index: index + 1 })"
                @click="removeRule(index)"
              >
                <Icon name="x" size="md" />
              </button>
            </template>
          </TitleCard>
          <div class="ag-form">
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
            <div>
              <span :id="`${fieldId}-rule-scope-label-${index}`" class="input-label">
                {{ t('admin.accounts.tempUnschedulable.scope') }}
              </span>
              <div
                role="radiogroup"
                :aria-labelledby="`${fieldId}-rule-scope-label-${index}`"
                :aria-describedby="`${fieldId}-rule-scope-hint-${index}`"
                class="ag-choice-grid ag-rooms"
                @keydown="navigateOptions"
              >
                <ChoiceButton
                  v-for="option in scopes"
                  :key="option.value"
                  radio
                  :selected="rule.scope === option.value"
                  :label="option.label"
                  :title="option.description"
                  :data-testid="`temp-unsched-scope-${option.value}`"
                  @click="rule.scope = option.value"
                />
              </div>
              <p :id="`${fieldId}-rule-scope-hint-${index}`" class="input-hint">{{ t('admin.accounts.tempUnschedulable.scopeHint') }}</p>
            </div>
            <div class="ag-wide">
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
        </section>

        <div class="ag-floor ag-rooms pause-adds" data-full="4">
          <button :id="`${fieldId}-add`" type="button" class="btn btn-secondary" @click="addRule()">
            <Icon name="plus" size="sm" aria-hidden="true" />
            {{ t('admin.accounts.tempUnschedulable.addRule') }}
          </button>
          <button v-for="preset in presets" :key="preset.rule.error_code" type="button" class="btn btn-secondary" @click="addRule(preset.rule)">
            <Icon name="plus" size="sm" aria-hidden="true" />
            {{ preset.label }}
          </button>
        </div>
      </div>
    </template>
  </SetSection>
</template>

<script setup lang="ts">
import { computed, nextTick, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import TitleCard from '@/components/common/TitleCard.vue'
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
.rule-moves { flex: 1 1 0; }
:root body .rule-moves > .btn:not(#ag):not(#ag) { min-width: 0; padding: 0 !important; }
/* A rule just added or moved takes the focus: the ring lies on the whole card, title included. */
.rule-block { position: relative; }
:root body .rule-block:focus-visible:not(#ag) { outline: 0 !important; }
.rule-block:focus-visible::after { content: ''; position: absolute; z-index: 1; inset: 3px; border: 2px solid var(--ag-ink); pointer-events: none; }
:root body .pause-adds > .btn:not(#ag):not(#ag) { padding-inline: 4px !important; }
</style>
