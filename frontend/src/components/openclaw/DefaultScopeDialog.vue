<template>
  <!-- A new default for every workspace: some of them may have chosen their own. One answer keeps those choices, the other
       replaces them, so the numbers stand in the answers and the one that keeps is the main act. -->
  <BaseDialog show width="narrow" :title="t('fleet.newDefault')" :description-id="messageId" @close="emit('answer', null)">
    <div class="ag-ask">
      <p class="text-sm font-medium [overflow-wrap:anywhere]">{{ model }}</p>
      <p :id="messageId" class="text-sm">{{ t('fleet.scopeQuestion', { count: apart }, apart) }}<template v-if="unread"> {{ t('fleet.scopeUnread', { count: unread }, unread) }}</template></p>
    </div>
    <template #footer>
      <div>
        <button type="button" class="btn btn-secondary" @click="emit('answer', null)">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-secondary" data-testid="fleet-scope-all" @click="emit('answer', 'all')">{{ t('fleet.scopeAll', { count: total }) }}</button>
        <button type="button" class="btn btn-primary" data-testid="fleet-scope-followers" @click="emit('answer', 'followers')">{{ t('fleet.scopeFollowers', { count: total - apart }) }}</button>
      </div>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { OpenClawDefaultScope } from '@/api/openclaw'
import BaseDialog from '@/components/common/BaseDialog.vue'

defineProps<{ model: string; total: number; apart: number; unread: number }>()
const emit = defineEmits<{ answer: [scope: OpenClawDefaultScope | null] }>()
const { t } = useI18n()
const messageId = useId()
</script>
