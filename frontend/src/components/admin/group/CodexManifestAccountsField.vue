<template>
  <SwitchSection
    :id="`${fieldId}-pinned-accounts-enabled`"
    :model-value="config.enabled"
    data-testid="codex-manifest-toggle"
    :title="t('admin.groups.codexModelsManifest.title')"
    :switch-label="t('admin.groups.codexModelsManifest.enable')"
    :hint="config.enabled ? t('admin.groups.codexModelsManifest.hint') : t('admin.groups.codexModelsManifest.disabledHint')"
    @update:model-value="emitUpdate({ enabled: $event })"
  >
    <div class="ag-wide">
      <RuleAccountSearch
        platform="openai"
        :group-id="groupId"
        :limit="10"
        :accounts="selectedAccounts"
        :label="t('admin.groups.codexModelsManifest.accounts')"
        :placeholder="t('admin.groups.codexModelsManifest.searchPlaceholder')"
        :empty-label="t('admin.groups.codexModelsManifest.searchEmpty')"
        test-prefix="codex-manifest"
        @select="selectAccount"
        @remove="removeAccount"
      />
      <p class="input-hint">{{ t('admin.groups.codexModelsManifest.enabledHint') }}</p>
    </div>
    <p v-if="showValidationError" class="ag-wide input-error-text" role="alert" data-testid="codex-manifest-validation-error">{{ t('admin.groups.codexModelsManifest.selectAtLeastOne') }}</p>
  </SwitchSection>
  <!-- The second one does not need pinned accounts: it also applies to what the scheduler finds. -->
  <SettingRooms>
    <SettingRow v-if="config.enabled" :label="t('admin.groups.codexModelsManifest.fallback')" :hint="t('admin.groups.codexModelsManifest.fallbackHint')" :control-id="`${fieldId}-switch-config-fallback-to-scheduler`">
      <Toggle
        :id="`${fieldId}-switch-config-fallback-to-scheduler`"
        compact
        data-testid="codex-manifest-fallback-toggle"
        :aria-label="t('admin.groups.codexModelsManifest.fallback')"
        :model-value="config.fallback_to_scheduler"
        @update:model-value="emitUpdate({ fallback_to_scheduler: $event })"
      />
    </SettingRow>
    <SettingRow :label="t('admin.groups.codexModelsManifest.keepHiddenAutoModes')" :hint="t('admin.groups.codexModelsManifest.keepHiddenAutoModesHint')" :control-id="`${fieldId}-keep-hidden-auto`">
      <Toggle
        :id="`${fieldId}-keep-hidden-auto`"
        compact
        data-testid="codex-manifest-keep-hidden-auto-modes-toggle"
        :aria-label="t('admin.groups.codexModelsManifest.keepHiddenAutoModes')"
        :model-value="config.keep_hidden_auto_modes ?? false"
        @update:model-value="emitUpdate({ keep_hidden_auto_modes: $event })"
      />
    </SettingRow>
  </SettingRooms>
</template>

<script setup lang="ts">
import { useId, computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import RuleAccountSearch from "@/components/admin/RuleAccountSearch.vue";
import SettingRow from "@/components/common/SettingRow.vue";
import Toggle from "@/components/common/Toggle.vue";
import SettingRooms from "./SettingRooms.vue";
import SwitchSection from "./SwitchSection.vue";
import type { CodexModelsManifestConfig } from "@/types";

const fieldId = useId();

interface SimpleAccount {
  id: number;
  name: string;
}

const props = defineProps<{
  groupId: number;
  modelValue: CodexModelsManifestConfig;
  /** 已选账号 ID → 名称映射；无法解析的 ID 以 #<id> 展示 */
  accountNames?: Record<number, string>;
}>();

const emit = defineEmits<{
  (event: "update:modelValue", value: CodexModelsManifestConfig): void;
}>();

const { t } = useI18n();

// 本次会话内新选账号的名称缓存：props.accountNames 只覆盖打开对话框时已存的
// ID，搜索新选的账号名称由组件自己记住，避免标签闪现 #<id>。
const localNames = ref<Record<number, string>>({});

const config = computed(() => props.modelValue);

const emitUpdate = (patch: Partial<CodexModelsManifestConfig>) => {
  emit("update:modelValue", { ...props.modelValue, ...patch });
};

const showValidationError = ref(false);
const selectedAccounts = computed(() =>
  config.value.account_ids.map((id) => ({
    id,
    name: props.accountNames?.[id] ?? localNames.value[id],
  })),
);

const selectAccount = (account: SimpleAccount) => {
  if (props.modelValue.account_ids.includes(account.id)) return;
  localNames.value[account.id] = account.name;
  emitUpdate({
    account_ids: [...props.modelValue.account_ids, account.id],
  });
  showValidationError.value = false;
};

const removeAccount = (id: number) => {
  emitUpdate({
    account_ids: props.modelValue.account_ids.filter(
      (accountId) => accountId !== id,
    ),
  });
};

/** 校验：开启后至少一个账号。返回是否通过；不通过时展示错误提示。 */
const validate = (): boolean => {
  if (props.modelValue.enabled && props.modelValue.account_ids.length === 0) {
    showValidationError.value = true;
    return false;
  }
  showValidationError.value = false;
  return true;
};

const resetValidation = () => {
  showValidationError.value = false;
};

defineExpose({ validate, resetValidation });
</script>
