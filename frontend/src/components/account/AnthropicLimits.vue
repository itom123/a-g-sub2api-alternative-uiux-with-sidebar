<template>
  <!-- What an Anthropic seat may use before it rests: cost in five hours, sessions, requests a minute. Each limit is a section under its own
       switch; its fields are there only while it is on. The sections stand straight in the stack of their dialog. -->
  <SetSection :title="t('admin.accounts.quotaControl.windowCost.label')">
    <template #right>
      <Toggle v-model="windowCostEnabled" compact :aria-label="t('admin.accounts.quotaControl.windowCost.label')" />
      <p class="input-hint">{{ t('admin.accounts.quotaControl.windowCost.hint') }}</p>
    </template>
    <template v-if="windowCostEnabled" #default>
      <div>
        <label :for="`${fieldId}-window-cost-limit`" class="input-label">{{ t('admin.accounts.quotaControl.windowCost.limit') }}</label>
        <div class="relative">
          <span class="absolute left-4 top-1/2 -translate-y-1/2" aria-hidden="true">¥</span>
          <CurrencyInput
            :id="`${fieldId}-window-cost-limit`"
            v-model.number="windowCostLimit"
            type="number"
            min="0"
            step="1"
            class="input pl-8"
            :placeholder="t('admin.accounts.quotaControl.windowCost.limitPlaceholder')"
          />
        </div>
        <p class="input-hint">{{ t('admin.accounts.quotaControl.windowCost.limitHint') }}</p>
      </div>
      <div>
        <label :for="`${fieldId}-window-cost-sticky-reserve`" class="input-label">{{ t('admin.accounts.quotaControl.windowCost.stickyReserve') }}</label>
        <div class="relative">
          <span class="absolute left-4 top-1/2 -translate-y-1/2" aria-hidden="true">¥</span>
          <CurrencyInput
            :id="`${fieldId}-window-cost-sticky-reserve`"
            v-model.number="windowCostStickyReserve"
            type="number"
            min="0"
            step="1"
            class="input pl-8"
            :placeholder="t('admin.accounts.quotaControl.windowCost.stickyReservePlaceholder')"
          />
        </div>
        <p class="input-hint">{{ t('admin.accounts.quotaControl.windowCost.stickyReserveHint') }}</p>
      </div>
    </template>
  </SetSection>

  <SetSection :title="t('admin.accounts.quotaControl.sessionLimit.label')">
    <template #right>
      <Toggle v-model="sessionLimitEnabled" compact :aria-label="t('admin.accounts.quotaControl.sessionLimit.label')" />
      <p class="input-hint">{{ t('admin.accounts.quotaControl.sessionLimit.hint') }}</p>
    </template>
    <template v-if="sessionLimitEnabled" #default>
      <div>
        <label :for="`${fieldId}-max-sessions`" class="input-label">{{ t('admin.accounts.quotaControl.sessionLimit.maxSessions') }}</label>
        <input
          :id="`${fieldId}-max-sessions`"
          v-model.number="maxSessions"
          type="number"
          min="1"
          step="1"
          class="input"
          :placeholder="t('admin.accounts.quotaControl.sessionLimit.maxSessionsPlaceholder')"
        />
      </div>
      <div>
        <label :for="`${fieldId}-session-idle-timeout`" class="input-label">{{ t('admin.accounts.quotaControl.sessionLimit.idleTimeout') }}</label>
        <div class="relative">
          <input
            :id="`${fieldId}-session-idle-timeout`"
            v-model.number="sessionIdleTimeout"
            type="number"
            min="1"
            step="1"
            class="input pr-14"
            :placeholder="t('admin.accounts.quotaControl.sessionLimit.idleTimeoutPlaceholder')"
          />
          <span class="absolute right-4 top-1/2 -translate-y-1/2">{{ t('common.minutes') }}</span>
        </div>
        <p class="input-hint">{{ t('admin.accounts.quotaControl.sessionLimit.idleTimeoutHint') }}</p>
      </div>
    </template>
  </SetSection>

  <SetSection bare :title="t('admin.accounts.quotaControl.rpmLimit.label')">
    <template #right>
      <Toggle v-model="rpmLimitEnabled" compact :aria-label="t('admin.accounts.quotaControl.rpmLimit.label')" />
      <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.hint') }}</p>
    </template>
    <template v-if="rpmLimitEnabled" #default>
      <div class="ag-sections">
        <div class="ag-choice-grid ag-rooms" role="group" :aria-label="t('admin.accounts.quotaControl.rpmLimit.strategy')">
          <ChoiceButton
            :label="t('admin.accounts.quotaControl.rpmLimit.strategyTiered')"
            :detail="t('admin.accounts.quotaControl.rpmLimit.strategyTieredHint')"
            :selected="rpmStrategy === 'tiered'"
            @click="rpmStrategy = 'tiered'"
          />
          <ChoiceButton
            :label="t('admin.accounts.quotaControl.rpmLimit.strategyStickyExempt')"
            :detail="t('admin.accounts.quotaControl.rpmLimit.strategyStickyExemptHint')"
            :selected="rpmStrategy === 'sticky_exempt'"
            @click="rpmStrategy = 'sticky_exempt'"
          />
        </div>
        <div class="ag-form" data-run>
          <div>
            <label :for="`${fieldId}-base-rpm`" class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.baseRpm') }}</label>
            <input
              :id="`${fieldId}-base-rpm`"
              v-model.number="baseRpm"
              type="number"
              min="1"
              max="1000"
              step="1"
              class="input"
              :placeholder="t('admin.accounts.quotaControl.rpmLimit.baseRpmPlaceholder')"
            />
            <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.baseRpmHint') }}</p>
          </div>
          <div v-if="rpmStrategy === 'tiered'">
            <label :for="`${fieldId}-rpm-sticky-buffer`" class="input-label">{{ t('admin.accounts.quotaControl.rpmLimit.stickyBuffer') }}</label>
            <input
              :id="`${fieldId}-rpm-sticky-buffer`"
              v-model.number="rpmStickyBuffer"
              type="number"
              min="1"
              step="1"
              class="input"
              :placeholder="t('admin.accounts.quotaControl.rpmLimit.stickyBufferPlaceholder')"
            />
            <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.stickyBufferHint') }}</p>
          </div>
        </div>
      </div>
    </template>
  </SetSection>

  <!-- 用户消息限速模式（独立于 RPM 开关，始终可见） -->
  <SetSection bare :title="t('admin.accounts.quotaControl.rpmLimit.userMsgQueue')">
    <div class="ag-choice-grid ag-rooms" style="--ag-rooms: 3" role="group" :aria-label="t('admin.accounts.quotaControl.rpmLimit.userMsgQueue')">
      <ChoiceButton
        v-for="option in queueOptions"
        :key="option.value"
        :label="option.label"
        :selected="userMsgQueueMode === option.value"
        @click="userMsgQueueMode = option.value"
      />
    </div>
    <p class="input-hint">{{ t('admin.accounts.quotaControl.rpmLimit.userMsgQueueHint') }}</p>
  </SetSection>
</template>

<script setup lang="ts">
import { useId, type PropType } from 'vue'
import { useI18n } from 'vue-i18n'
import ChoiceButton from '@/components/common/ChoiceButton.vue'
import CurrencyInput from '@/components/common/CurrencyInput.vue'
import SetSection from '@/components/common/SetSection.vue'
import Toggle from '@/components/common/Toggle.vue'

defineProps<{ queueOptions: Array<{ value: string; label: string }> }>()
// An emptied number field reports '' (v-model.number) and the forms keep it so: the runtime type stays open.
const windowCostEnabled = defineModel<boolean>('windowCostEnabled', { required: true })
const windowCostLimit = defineModel('windowCostLimit', { type: null as unknown as PropType<number | null>, required: true })
const windowCostStickyReserve = defineModel('windowCostStickyReserve', { type: null as unknown as PropType<number | null>, required: true })
const sessionLimitEnabled = defineModel<boolean>('sessionLimitEnabled', { required: true })
const maxSessions = defineModel('maxSessions', { type: null as unknown as PropType<number | null>, required: true })
const sessionIdleTimeout = defineModel('sessionIdleTimeout', { type: null as unknown as PropType<number | null>, required: true })
const rpmLimitEnabled = defineModel<boolean>('rpmLimitEnabled', { required: true })
const baseRpm = defineModel('baseRpm', { type: null as unknown as PropType<number | null>, required: true })
const rpmStrategy = defineModel<'tiered' | 'sticky_exempt'>('rpmStrategy', { required: true })
const rpmStickyBuffer = defineModel('rpmStickyBuffer', { type: null as unknown as PropType<number | null>, required: true })
const userMsgQueueMode = defineModel<string>('userMsgQueueMode', { required: true })

const { t } = useI18n()
const fieldId = useId()
</script>
