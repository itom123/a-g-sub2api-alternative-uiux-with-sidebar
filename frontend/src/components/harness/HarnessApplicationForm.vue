<template>
  <div class="ag-set" data-testid="harness-application">
    <section class="ag-star harness-application" aria-labelledby="harness-application-title">
      <h2 id="harness-application-title">{{ t('harness.applicationTitle') }}</h2>
      <p v-if="!application && loading" role="status">{{ t('common.loading') }}</p>
      <p v-else-if="application && application.status !== 'none'" role="status">
        {{ t('harness.applicationStatus.' + application.status) }}
      </p>
      <template v-if="canApply">
        <p>{{ t('harness.applicationDescription') }}</p>
        <form data-span="half" @submit.prevent="submit">
          <div>
            <label class="input-label" for="harness-reason">{{ t('harness.applicationReason') }}</label>
            <textarea id="harness-reason" v-model="reason" class="input" maxlength="500" rows="3" :disabled="submitting" />
          </div>
          <button class="btn btn-primary" :disabled="loading || submitting">
            {{ submitting ? t('common.saving') : t('harness.apply') }}
          </button>
        </form>
      </template>
      <p v-if="error" role="alert" class="input-error-text">{{ error }}</p>
      <RefreshButton size="md" :loading="loading" :disabled="loading || submitting" @refresh="load(true)" />
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { getHarnessApplication, requestHarnessApplication, type HarnessApplication } from '@/api/harness'
import RefreshButton from '@/components/common/RefreshButton.vue'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuthStore()
const scope = new AbortController()
const application = ref<HarnessApplication>()
const reason = ref('')
const loading = ref(false)
const submitting = ref(false)
const error = ref('')
const canApply = computed(() => application.value && ['none', 'rejected', 'revoked'].includes(application.value.status))

async function load(recheck: boolean) {
  if (loading.value || submitting.value) return
  loading.value = true
  error.value = ''
  try {
    application.value = await getHarnessApplication(scope.signal)
    // Approval alone cannot open the workspace. Refresh the private membership on demand.
    if (recheck && !scope.signal.aborted && application.value.status === 'approved') await auth.refreshUser()
  } catch {
    error.value = t('harness.applicationError')
  } finally {
    loading.value = false
  }
}

async function submit() {
  if (!canApply.value || loading.value || submitting.value) return
  submitting.value = true
  error.value = ''
  try {
    application.value = await requestHarnessApplication(reason.value.trim())
    reason.value = ''
  } catch {
    error.value = t('harness.applicationSubmitError')
  } finally {
    submitting.value = false
  }
}

onMounted(() => { void load(false) })
onBeforeUnmount(() => scope.abort())
</script>

<style scoped>
.harness-application { align-content: center; min-height: calc(var(--ag-space-05) * 22); }
.harness-application > p { max-width: min(60ch, 100% - 4 * var(--ag-space-05)); text-wrap: balance; }
.harness-application form { display: grid; gap: var(--ag-space-09); text-align: left; }
.harness-application textarea { display: block; width: 100%; }
.harness-application form > .btn { justify-self: center; width: 50%; }
@media (max-width: 767px) { .harness-application form > .btn { width: 100%; } }
</style>
