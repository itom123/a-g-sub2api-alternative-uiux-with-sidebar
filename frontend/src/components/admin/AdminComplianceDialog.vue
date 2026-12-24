<template>
  <BaseDialog
    :show="Boolean(visible)"
    :title="t('adminCompliance.title')"
    width="wide"
    :close-on-escape="false"
    :close-on-click-outside="false"
    :show-close-button="false"
    :z-index="80"
    @close="noop"
  >
    <div class="ag-sections">
      <div class="compliance-notice" role="note">
        <p><Icon name="exclamationTriangle" size="sm" aria-hidden="true" />{{ t('adminCompliance.blockingNotice') }}</p>
        <p>{{ t('adminCompliance.riskNotice') }}</p>
      </div>

      <SetSection bare :title="`${t('adminCompliance.version')} ${complianceStore.status?.version || 'v2026.06.10'}`">
        <template #right>
          <a :href="documentUrl" target="_blank" rel="noopener noreferrer" class="btn btn-secondary">
            <Icon name="externalLink" size="sm" aria-hidden="true" />
            {{ t('adminCompliance.openDocument') }}
          </a>
        </template>
        <div v-focus class="legal-document-content" tabindex="0" role="region" :aria-label="t('legal.adminCompliance')" v-html="renderedDocument"></div>
      </SetSection>

      <!-- When it has to be confirmed again, and who answers for what. -->
      <div class="ag-rooms" data-stack>
        <p class="ag-room compliance-note">{{ t('adminCompliance.documentSource') }}</p>
        <p class="ag-room compliance-note">{{ t('adminCompliance.legalNote') }}</p>
      </div>

      <SetSection :title="t('adminCompliance.inputLabel')">
        <div class="ag-wide">
          <label for="admin-compliance-phrase" class="compliance-phrase"><span class="sr-only">{{ t('adminCompliance.inputLabel') }}</span>{{ expectedPhrase }}</label>
          <Input
            id="admin-compliance-phrase"
            v-model="typedPhrase"
            :placeholder="t('adminCompliance.inputPlaceholder')"
            autocomplete="off"
            :disabled="complianceStore.submitting"
            :error="inputError"
            @enter="submit"
          />
        </div>
      </SetSection>
    </div>

    <template #footer>
      <button type="button" class="btn btn-secondary" :disabled="complianceStore.submitting" @click="logout">{{ t('adminCompliance.logout') }}</button>
      <button type="button" class="btn btn-primary" :disabled="!canSubmit || complianceStore.submitting" @click="submit">
        {{ t(complianceStore.submitting ? 'common.submitting' : 'adminCompliance.accept') }}
      </button>
    </template>
  </BaseDialog>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import Input from '@/components/common/Input.vue'
import SetSection from '@/components/common/SetSection.vue'
import Icon from '@/components/icons/Icon.vue'
import { useAdminComplianceStore, useAppStore, useAuthStore } from '@/stores'
import { ADMIN_COMPLIANCE_DOCUMENT_URL } from '@/stores/adminCompliance'
import { getLocale } from '@/i18n'
import zhDocument from '../../../../docs/legal/admin-compliance.zh.md?raw'
import enDocument from '../../../../docs/legal/admin-compliance.en.md?raw'

const { t } = useI18n()
const complianceStore = useAdminComplianceStore()
const authStore = useAuthStore()
const appStore = useAppStore()
const typedPhrase = ref('')
const attemptedSubmit = ref(false)

marked.setOptions({
  breaks: true,
  gfm: true,
})

const visible = computed(() => authStore.isAuthenticated && authStore.isAdmin && complianceStore.shouldShow)
const expectedPhrase = computed(() => complianceStore.expectedPhrase)
const canSubmit = computed(() => typedPhrase.value.trim() === expectedPhrase.value)
const currentDocument = computed(() => getLocale() === 'zh' ? zhDocument : enDocument)
const documentUrl = computed(() => {
  if (getLocale() === 'zh') {
    return complianceStore.status?.document_url_zh || ADMIN_COMPLIANCE_DOCUMENT_URL
  }
  return complianceStore.status?.document_url_en || ADMIN_COMPLIANCE_DOCUMENT_URL
})
const inputError = computed(() => {
  if (!attemptedSubmit.value || canSubmit.value) {
    return ''
  }
  return t('adminCompliance.inputMismatch')
})
const renderedDocument = computed(() => {
  const html = marked.parse(currentDocument.value) as string
  return DOMPurify.sanitize(html)
})

watch(expectedPhrase, () => {
  typedPhrase.value = ''
  attemptedSubmit.value = false
})

watch(visible, (isVisible) => {
  if (isVisible) {
    typedPhrase.value = ''
    attemptedSubmit.value = false
  }
})

// The dialog opens on the agreement itself: it is there to be read, and the arrow keys scroll it.
const vFocus = { mounted: (element: HTMLElement) => element.focus({ preventScroll: true }) }

function noop(): void {
  // 强制确认弹窗不允许通过关闭按钮绕过。
}

async function submit(): Promise<void> {
  attemptedSubmit.value = true
  if (!canSubmit.value) {
    return
  }

  try {
    const status = await complianceStore.accept(typedPhrase.value.trim())
    if (!status.required) {
      appStore.showSuccess(t('adminCompliance.accepted'))
      typedPhrase.value = ''
      attemptedSubmit.value = false
    }
  } catch (error) {
    const message = (error as { message?: string })?.message || t('adminCompliance.acceptFailed')
    appStore.showError(message)
  }
}

async function logout(): Promise<void> {
  await authStore.logout()
  window.location.href = '/login'
}
</script>

<style scoped>
:root body .compliance-notice:not(#ag) { padding: var(--ag-space-06); text-align: center; text-wrap: balance; }
:root body .compliance-notice > p:not(#ag) { margin: 0; line-height: var(--ag-lead-body); }
:root body .compliance-notice > p:first-child:not(#ag) { font-weight: 600; color: var(--ag-warn-ink) !important; }
.compliance-notice svg { display: inline-block; margin-right: var(--ag-space-03); vertical-align: -2px; }
:root body .compliance-note:not(#ag) { margin: 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-wrap: balance; }
:root body .compliance-phrase:not(#ag) { display: block; margin: 0 0 var(--ag-space-05); font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: center; user-select: all; }

/* The agreement itself: its name and version on the axis, the paragraphs flush left. */
:root body .legal-document-content:not(#ag) { min-height: 240px; max-height: 40vh; padding: var(--ag-space-06); overflow: auto; overflow-wrap: anywhere; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
/* It takes the focus as the dialog opens: the ring lies inside its room, not across the line of the title above. */
:root body .legal-document-content:focus-visible:not(#ag):not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
/* On a short window the agreement gives up height, so that the phrase to type is in view with it. */
@media (max-height: 799px) { :root body .legal-document-content:not(#ag):not(#ag) { min-height: var(--ag-space-13); max-height: 24vh; } }
:root body .legal-document-content:not(#ag) :deep(:is(h1, h2, p, ul, ol)) { margin: 0 0 var(--ag-space-05); font-size: inherit; line-height: inherit; }
:root body .legal-document-content:not(#ag) :deep(h1) { margin-bottom: 0; font-size: var(--ag-type-title); font-weight: 600; line-height: var(--ag-lead-title); text-align: center; }
:root body .legal-document-content:not(#ag) :deep(h1 + p) { margin-bottom: var(--ag-space-06); text-align: center; }
:root body .legal-document-content:not(#ag) :deep(h2) { margin: var(--ag-space-07) 0 var(--ag-space-03); font-weight: 600; }
:root body .legal-document-content:not(#ag) :deep(:is(ul, ol)) { padding-left: var(--ag-space-06); }
.legal-document-content :deep(ul) { list-style: square; }
.legal-document-content :deep(ol) { list-style: decimal; }
.legal-document-content :deep(li) { margin-bottom: var(--ag-space-03); }
.legal-document-content :deep(strong) { font-weight: 600; }
.legal-document-content :deep(> :last-child) { margin-bottom: 0; }
@media (max-width: 767px) {
  :root body .compliance-notice:not(#ag), :root body .legal-document-content:not(#ag) { padding: var(--ag-space-05); }
}
</style>
