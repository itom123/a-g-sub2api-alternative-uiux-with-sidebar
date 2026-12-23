<template>
  <div class="border-t border-gray-200 pt-4 mt-4 dark:border-dark-400">
    <div class="mb-3 flex items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        <label :for="`${fieldId}-pinned-accounts-enabled`" class="text-sm font-medium text-gray-700 dark:text-gray-300">
          {{ t("admin.groups.codexModelsManifest.title") }}
        </label>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {{ t("admin.groups.codexModelsManifest.hint") }}
        </p>
      </div>
      <Toggle :id="`${fieldId}-pinned-accounts-enabled`"
        data-testid="codex-manifest-toggle"
        :aria-label="t('admin.groups.codexModelsManifest.enable')"
        :model-value="config.enabled"
        @update:model-value="emitUpdate({ enabled: $event })"
      />
    </div>

    <div v-if="config.enabled">
      <p
        class="mb-2 text-xs text-gray-500 dark:text-gray-400"
      >
        {{ t("admin.groups.codexModelsManifest.enabledHint") }}
      </p>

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

      <!-- 回退子开关 -->
      <div class="mt-3 flex items-start justify-between gap-3">
        <div class="min-w-0 flex-1">
          <label :for="`${fieldId}-switch-config-fallback-to-scheduler`" class="text-sm text-gray-700 dark:text-gray-300">
            {{ t("admin.groups.codexModelsManifest.fallback") }}
          </label>
          <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
            {{ t("admin.groups.codexModelsManifest.fallbackHint") }}
          </p>
        </div>
        <Toggle :id="`${fieldId}-switch-config-fallback-to-scheduler`"
          data-testid="codex-manifest-fallback-toggle"
          :aria-label="t('admin.groups.codexModelsManifest.fallback')"
          :model-value="config.fallback_to_scheduler"
          @update:model-value="emitUpdate({ fallback_to_scheduler: $event })"
        />
      </div>

      <p
        v-if="showValidationError"
        class="mt-2 text-xs text-red-600 dark:text-red-400"
        role="alert"
        data-testid="codex-manifest-validation-error"
      >
        {{ t("admin.groups.codexModelsManifest.selectAtLeastOne") }}
      </p>
    </div>
    <p v-else class="text-xs text-gray-500 dark:text-gray-400">
      {{ t("admin.groups.codexModelsManifest.disabledHint") }}
    </p>

    <!-- Independent of pinned accounts: also applies to scheduler discovery. -->
    <div class="mt-3 flex items-start justify-between gap-3">
      <div class="min-w-0 flex-1">
        <label class="text-sm text-gray-700 dark:text-gray-300">
          {{ t("admin.groups.codexModelsManifest.keepHiddenAutoModes") }}
        </label>
        <p class="mt-1 text-xs text-gray-500 dark:text-gray-400">
          {{ t("admin.groups.codexModelsManifest.keepHiddenAutoModesHint") }}
        </p>
      </div>
      <Toggle
        :id="`${fieldId}-keep-hidden-auto`"
        data-testid="codex-manifest-keep-hidden-auto-modes-toggle"
        :aria-label="t('admin.groups.codexModelsManifest.keepHiddenAutoModes')"
        :model-value="config.keep_hidden_auto_modes ?? false"
        @update:model-value="emitUpdate({ keep_hidden_auto_modes: $event })"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { useId, computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import RuleAccountSearch from "@/components/admin/RuleAccountSearch.vue";
import Toggle from "@/components/common/Toggle.vue";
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
