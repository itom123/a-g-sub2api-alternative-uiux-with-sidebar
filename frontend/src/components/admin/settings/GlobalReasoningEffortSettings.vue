<template>
  <SetSection bare :level="2" :title="t('admin.settings.globalReasoning.title')" data-testid="global-reasoning-effort-settings" :aria-busy="(!copy.ready && !copy.lost) || saving">
    <template v-if="!copy.lost" #right>
      <Toggle v-model="enabled" compact :disabled="!copy.ready || saving" :aria-label="t('admin.settings.globalReasoning.enabled')" />
    </template>
    <div class="ag-sections">
      <SectionState v-if="!copy.ready" :lost="copy.lost" />
      <!-- Off, the rules do nothing: they are kept, not shown, unless one of them stands in the way of the save. -->
      <fieldset v-show="enabled || broken" :disabled="!copy.ready || saving" class="reasoning-rules">
        <ReasoningEffortPolicyFields ref="editor" id-prefix="global-reasoning" platform="composite" max-effort="" over-limit="downgrade"
          v-model:mappings="mappings" mappings-only ordered
          :title="t('admin.settings.globalReasoning.title')" :hint="t('admin.settings.globalReasoning.hint')" />
      </fieldset>
    </div>
    <template #foot>
      <SectionSave :lost="copy.lost" :changed="copy.changed" :saving="saving" @save="save" @retry="load" />
    </template>
  </SetSection>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import SetSection from '@/components/common/SetSection.vue';
import Toggle from '@/components/common/Toggle.vue';
import ReasoningEffortPolicyFields from '@/components/admin/group/ReasoningEffortPolicyFields.vue';
import { getGlobalReasoningEffortSettings, updateGlobalReasoningEffortSettings, type GlobalReasoningEffortSettings } from '@/api/admin/reasoningEffort';
import { useAppStore } from '@/stores';
import SectionSave from './SectionSave.vue';
import SectionState from './SectionState.vue';
import { useSavedCopy } from './useSavedCopy';
import { reasoningEffortMappingsToAPI, reasoningEffortMappingsToRows, type ReasoningEffortMappingRow } from '@/views/admin/groupsReasoningEffort';

const { t } = useI18n();
const appStore = useAppStore();
const editor = ref<InstanceType<typeof ReasoningEffortPolicyFields> | null>(null);
const enabled = ref(false);
const mappings = ref<ReasoningEffortMappingRow[]>([]);
const copy = useSavedCopy(() => ({ enabled: enabled.value, mappings: mappings.value }));
const saving = ref(false);
const broken = ref(false);

function apply(settings: GlobalReasoningEffortSettings) {
  if (typeof settings?.enabled !== 'boolean' || !Array.isArray(settings.mappings)) {
    throw new Error('Invalid global reasoning effort settings response');
  }
  enabled.value = settings.enabled;
  mappings.value = reasoningEffortMappingsToRows(settings.mappings, 'composite', true);
  editor.value?.resetValidation();
  broken.value = false;
  copy.keep();
}

async function load() {
  copy.wait();
  try {
    apply(await getGlobalReasoningEffortSettings());
  } catch {
    copy.lose();
  }
}

async function save() {
  if (!copy.ready || saving.value) return;
  broken.value = !editor.value?.validate();
  if (broken.value) return;
  saving.value = true;
  try {
    apply(await updateGlobalReasoningEffortSettings({ enabled: enabled.value, mappings: reasoningEffortMappingsToAPI(mappings.value) }));
    appStore.showSuccess(t('admin.settings.globalReasoning.saved'));
  } catch {
    appStore.showError(t('admin.settings.globalReasoning.saveError'));
  } finally {
    saving.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.reasoning-rules { min-width: 0; margin: 0; padding: 0; border: 0; }
</style>
