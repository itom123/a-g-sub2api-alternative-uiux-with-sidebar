<template>
  <AuthLayout :title="pageTitle" :log="false" class="ag-legal">
    <div class="ag-auth-step">
      <div v-if="loading" class="ag-auth-body ag-auth-say"><LoadingSpinner /></div>
      <div v-else-if="notice" class="ag-auth-body ag-auth-say"><p :role="loadError ? 'alert' : 'status'"><Sentences :text="notice" /></p></div>
      <template v-else>
        <p v-if="updatedAt" class="ag-auth-note">{{ t('legal.updatedAt', { date: updatedAt }) }}</p>
        <article class="ag-auth-body legal-document-content" v-html="renderedHtml"></article>
      </template>
      <div class="ag-floor" data-bleed>
        <RouterLink to="/home" class="btn btn-secondary">{{ t('nav.palette.home') }}</RouterLink>
        <RouterLink to="/login" class="btn btn-secondary">{{ t('home.login') }}</RouterLink>
      </div>
    </div>
  </AuthLayout>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useI18n } from 'vue-i18n'
import { getLocale } from '@/i18n'
import { AuthLayout } from '@/components/layout'
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import Sentences from '@/components/auth/Sentences.vue'
import { useAppStore } from '@/stores/app'
import type { LoginAgreementDocument } from '@/types'
import zhAdminCompliance from '../../../../docs/legal/admin-compliance.zh.md?raw'
import enAdminCompliance from '../../../../docs/legal/admin-compliance.en.md?raw'

const route = useRoute()
const { t } = useI18n()
const appStore = useAppStore()
const settings = computed(() => appStore.cachedPublicSettings)
const loading = ref(!settings.value)
const loadError = ref(false)

marked.setOptions({
  breaks: true,
  gfm: true,
})

const documentId = computed(() => String(route.params.documentId || ''))
const isAdminComplianceDocument = computed(() => documentId.value === 'admin-compliance')
const documents = computed(() => settings.value?.login_agreement_documents ?? [])
const updatedAt = computed(() =>
  isAdminComplianceDocument.value ? '' : settings.value?.login_agreement_updated_at || ''
)

const currentDocument = computed<LoginAgreementDocument | null>(() => {
  if (isAdminComplianceDocument.value) {
    return {
      id: 'admin-compliance',
      title: t('legal.adminCompliance'),
      content_md: getLocale() === 'zh' ? zhAdminCompliance : enAdminCompliance
    }
  }
  const id = documentId.value
  if (!id) {
    return null
  }
  return documents.value.find((doc) => doc.id === id) ?? null
})

const pageTitle = computed(() => {
  if (loading.value) return t('legal.loginAgreement')
  if (loadError.value) return t('legal.loadFailed')
  return currentDocument.value?.title || t('legal.notFound')
})

// A document that begins with its own name does not say it twice: the frame's head has it.
const content = computed(() => {
  const text = currentDocument.value?.content_md?.trim() || ''
  const heading = /^#[ \t]+(.+?)[ \t]*(?:\r?\n|$)/.exec(text)
  const title = currentDocument.value?.title || ''
  return heading && (title.includes(heading[1]!) || heading[1]!.includes(title)) ? text.slice(heading[0].length).trim() : text
})

const notice = computed(() => {
  if (loadError.value) return t('legal.retryLater')
  if (!currentDocument.value) return t('legal.notFoundDescription')
  return content.value ? '' : t('legal.empty')
})

const renderedHtml = computed(() => (content.value ? DOMPurify.sanitize(marked.parse(content.value) as string) : ''))

onMounted(async () => {
  loadError.value = false
  const loadedSettings = await appStore.fetchPublicSettings()
  if (!loadedSettings) {
    loadError.value = true
  }
  loading.value = false
})
</script>

<style scoped>
/* A document is read, not answered: its lines keep the left margin, its blocks keep the frame's. A short one stands in the middle of its room. */
.legal-document-content { padding: var(--ag-space-06); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); overflow-wrap: anywhere; }
.legal-document-content :deep(> :first-child) { margin-top: 0 !important; }
.legal-document-content :deep(> :last-child) { margin-bottom: 0 !important; }
:root body .legal-document-content :deep(:is(h1, h2, h3, h4, h5, h6):not(#ag)) { margin: var(--ag-space-07) 0 var(--ag-space-05); font-size: var(--ag-type-reading); font-weight: 600; line-height: var(--ag-lead-reading); }
/* The frame's head has the document's name; its chapters are section titles. */
:root body .legal-document-content :deep(h1:not(#ag)) { font-size: var(--ag-type-title); line-height: var(--ag-lead-title); }
:root body .legal-document-content :deep(h2:not(#ag)) { font-size: var(--ag-type-subtitle); line-height: var(--ag-lead-subtitle); }
.legal-document-content :deep(:is(p, ul, ol, blockquote, pre, table, img)) { margin: 0 0 var(--ag-space-05); }
.legal-document-content :deep(ul) { padding-left: var(--ag-space-06); list-style: square; }
.legal-document-content :deep(ol) { padding-left: var(--ag-space-07); list-style: decimal; }
.legal-document-content :deep(li) { margin-bottom: var(--ag-space-03); }
.legal-document-content :deep(a) { text-decoration: underline; text-underline-offset: 4px; }
/* Inside the frame nothing draws a second ink box: a quotation, code and a table have soft lines. */
:root body .legal-document-content :deep(blockquote:not(#ag)) { padding-left: var(--ag-space-05); border-left: 1px solid var(--ag-wall) !important; }
:root body .legal-document-content :deep(pre:not(#ag)) { overflow-x: auto; padding: var(--ag-space-05); border: 1px solid var(--ag-wall) !important; }
.legal-document-content :deep(table) { display: block; overflow-x: auto; border-collapse: collapse; }
:root body .legal-document-content :deep(:is(th, td):not(#ag):not(#ag)) { padding: var(--ag-space-03) var(--ag-space-05); border: 1px solid var(--ag-wall) !important; text-align: left; }
.legal-document-content :deep(img) { height: auto; max-width: 100%; }
.legal-document-content :deep(hr) { margin: var(--ag-space-07) 0; border: 0; border-top: 1px solid var(--ag-wall) !important; }
@media (max-width: 767px) { .legal-document-content { padding: var(--ag-space-05); } }
</style>
