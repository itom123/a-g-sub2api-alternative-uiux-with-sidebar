<template>
  <p v-if="mode === 'checkbox' && documents.length > 0" class="ag-auth-consent">
    <input
      id="login-agreement-consent"
      type="checkbox"
      :checked="accepted"
      @change="handleCheckboxChange"
    />
    <span>
      <label for="login-agreement-consent">{{ t('legal.loginAgreementPrompt.checkboxPrefix') }}</label>
      <!-- A name and the comma behind it keep together; a line ends between two of them. -->
      <template v-for="(doc, index) in documents" :key="doc.id || doc.title">
        <span class="ag-auth-document"><RouterLink :to="agreementDocumentRoute(doc)" target="_blank" rel="noopener noreferrer">{{ doc.title }}</RouterLink><template v-if="index < documents.length - 1">{{ separator.trim() }}</template></span>
        <template v-if="index < documents.length - 1 && separator.endsWith(' ')">{{ ' ' }}</template>
      </template>
    </span>
  </p>

  <!-- Until the terms are accepted the fields above and the button below stay shut: this pair says why and opens them. -->
  <div v-else-if="!accepted && documents.length > 0" class="ag-floor" data-bleed>
    <p class="ag-auth-reason">{{ t('legal.loginAgreementPrompt.noticeTitle') }}</p>
    <button type="button" class="btn btn-primary" @click="emit('open')">{{ t('legal.loginAgreementPrompt.viewTerms') }}</button>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LoginAgreementDocument } from '@/types'
import { agreementDocumentRoute } from './agreementDocuments'

const { t } = useI18n()

const props = defineProps<{
  accepted: boolean
  documents: LoginAgreementDocument[]
  mode: 'modal' | 'checkbox' | string
}>()

const emit = defineEmits<{
  accept: []
  reject: []
  open: []
}>()

const documents = computed(() => props.documents.filter((doc) => doc.title.trim()))
const separator = computed(() => t('legal.loginAgreementPrompt.documentSeparator'))

function handleCheckboxChange(event: Event): void {
  const checked = (event.target as HTMLInputElement).checked
  if (checked) {
    emit('accept')
  } else {
    emit('reject')
  }
}
</script>
