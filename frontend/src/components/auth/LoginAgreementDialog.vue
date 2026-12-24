<template>
  <!-- The terms take the form's own place in the frame: what changed, the documents as equal rooms, the two answers. -->
  <section class="ag-auth-step" :aria-label="t('legal.loginAgreementPrompt.dialogTitle')">
    <div class="ag-auth-body ag-auth-say">
      <p><Sentences :text="notice" /></p>
    </div>
    <nav
      class="ag-rooms ag-auth-documents"
      :aria-label="t('legal.loginAgreementPrompt.relatedDocuments')"
      :style="{ '--ag-rooms': columns }"
      :data-last-wide="columns === 2 && documents.length % 2 ? '' : undefined"
    >
      <RouterLink
        v-for="doc in documents"
        :key="doc.id || doc.title"
        :to="agreementDocumentRoute(doc)"
        target="_blank"
        rel="noopener noreferrer"
      >
        {{ doc.title }}
      </RouterLink>
    </nav>
    <div class="ag-floor" data-bleed>
      <button type="button" class="btn btn-secondary" @click="emit('reject')">{{ t('legal.loginAgreementPrompt.reject') }}</button>
      <button type="button" class="btn btn-primary" @click="emit('accept')">{{ t('legal.loginAgreementPrompt.accept') }}</button>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LoginAgreementDocument } from '@/types'
import { agreementDocumentRoute } from './agreementDocuments'
import Sentences from './Sentences.vue'

const { t } = useI18n()

const props = withDefaults(defineProps<{
  documents: LoginAgreementDocument[]
  updatedAt?: string
}>(), {
  updatedAt: ''
})

const emit = defineEmits<{
  accept: []
  reject: []
}>()

const documents = computed(() => props.documents.filter((doc) => doc.title.trim()))
const notice = computed(() =>
  t('legal.loginAgreementPrompt.dialogDescription', { date: props.updatedAt || t('legal.loginAgreementPrompt.recently') })
)
// Rows are always full: three abreast when the count is a multiple of three, else two, an odd last one taking its row.
const columns = computed(() => {
  const count = documents.value.length
  return count % 2 && count % 3 === 0 ? 3 : count === 1 ? 1 : 2
})
</script>
