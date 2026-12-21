<template>
  <section data-testid="global-reasoning-effort-settings" class="card p-6 space-y-4" :aria-label="t('admin.settings.globalReasoning.title')" :aria-busy="loading || saving">
    <p v-if="error" role="alert" class="text-sm text-red-600 dark:text-red-400">{{ error }}</p>
    <p v-if="notice" role="status" class="text-sm text-green-600 dark:text-green-400">{{ notice }}</p>
    <p v-if="loading" class="text-sm text-gray-500">{{ t('common.loading') }}</p>
    <fieldset :disabled="!loaded || saving" class="space-y-4 min-w-0">
      <label class="inline-flex items-center gap-2 text-sm">
        <input v-model="enabled" type="checkbox" class="rounded border-gray-300 text-primary-600 focus:ring-primary-500" />
        {{ t('admin.settings.globalReasoning.enabled') }}
      </label>
      <ReasoningEffortPolicyFields ref="editor" id-prefix="global-reasoning" platform="composite" max-effort="" over-limit="downgrade"
        v-model:mappings="mappings" mappings-only ordered
        :title="t('admin.settings.globalReasoning.title')" :hint="t('admin.settings.globalReasoning.hint')" />
      <div class="flex justify-end">
        <button type="button" class="btn btn-primary btn-sm" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
      </div>
    </fieldset>
    <button v-if="!loaded && !loading" type="button" class="btn btn-secondary btn-sm" @click="load">{{ t('admin.settings.globalReasoning.retry') }}</button>
  </section>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import ReasoningEffortPolicyFields from '@/components/admin/group/ReasoningEffortPolicyFields.vue';
import { getGlobalReasoningEffortSettings, updateGlobalReasoningEffortSettings, type GlobalReasoningEffortSettings } from '@/api/admin/reasoningEffort';
import { reasoningEffortMappingsToAPI, reasoningEffortMappingsToRows, type ReasoningEffortMappingRow } from '@/views/admin/groupsReasoningEffort';

const { t } = useI18n();
const editor = ref<InstanceType<typeof ReasoningEffortPolicyFields> | null>(null);
const enabled = ref(false);
const mappings = ref<ReasoningEffortMappingRow[]>([]);
const loaded = ref(false);
const loading = ref(false);
const saving = ref(false);
const error = ref('');
const notice = ref('');

function apply(settings: GlobalReasoningEffortSettings) {
  if (typeof settings?.enabled !== 'boolean' || !Array.isArray(settings.mappings)) {
    throw new Error('Invalid global reasoning effort settings response');
  }
  enabled.value = settings.enabled;
  mappings.value = reasoningEffortMappingsToRows(settings.mappings, 'composite', true);
  editor.value?.resetValidation();
}

async function load() {
  loading.value = true;
  error.value = '';
  try {
    apply(await getGlobalReasoningEffortSettings());
    loaded.value = true;
  } catch {
    error.value = t('admin.settings.globalReasoning.loadError');
  } finally {
    loading.value = false;
  }
}

async function save() {
  if (!loaded.value || saving.value || !editor.value?.validate()) return;
  saving.value = true;
  error.value = '';
  notice.value = '';
  try {
    apply(await updateGlobalReasoningEffortSettings({ enabled: enabled.value, mappings: reasoningEffortMappingsToAPI(mappings.value) }));
    notice.value = t('admin.settings.globalReasoning.saved');
  } catch {
    error.value = t('admin.settings.globalReasoning.saveError');
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>
