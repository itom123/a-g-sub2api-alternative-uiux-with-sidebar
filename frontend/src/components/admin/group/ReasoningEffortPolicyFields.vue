<template>
  <!-- The ceiling, then the mappings: each one a record (which models), its pairs lines under it (which value becomes which). -->
  <section class="ag-section reasoning-policy">
    <TitleCard v-if="!mappingsOnly" :title="t('admin.groups.form.reasoningPolicy')" />
    <!-- What happens above the ceiling is a question only once there is one. -->
    <div v-if="!mappingsOnly" class="ag-form" data-run>
      <div>
        <label :for="`${idPrefix}-max-effort`" class="input-label">{{ t('admin.groups.form.maxReasoningEffort') }}</label>
        <Select
          :id="`${idPrefix}-max-effort`"
          :model-value="maxEffort"
          :options="reasoningEffortOptions"
          :placeholder="t('admin.groups.form.maxReasoningEffortUnlimited')"
          :aria-label="t('admin.groups.form.maxReasoningEffort')"
          :searchable="false"
          clearable
          @update:model-value="updateMaxEffort"
        />
        <p class="input-hint">{{ t('admin.groups.form.maxReasoningEffortHint') }}</p>
      </div>
      <div v-if="maxEffort">
        <label :for="`${idPrefix}-over-limit`" class="input-label">{{ t('admin.groups.form.maxReasoningEffortOverLimit') }}</label>
        <Select
          :id="`${idPrefix}-over-limit`"
          :model-value="overLimit"
          :options="overLimitOptions"
          :aria-label="t('admin.groups.form.maxReasoningEffortOverLimit')"
          :searchable="false"
          @update:model-value="updateOverLimit"
        />
        <p class="input-hint">{{ t('admin.groups.form.maxReasoningEffortOverLimitHint') }}</p>
      </div>
    </div>

    <!-- The section that holds only the mappings has their title already. -->
    <TitleCard v-if="!mappingsOnly && mappings.length" :title="title || t('admin.groups.form.reasoningEffortMappings')" :level="4" />
    <div
      v-for="(group, groupIndex) in mappings"
      :key="group.id"
      class="reasoning-mapping"
      @dragover="ordered && $event.preventDefault()"
      @drop="dropGroup(groupIndex, $event)"
    >
      <div v-if="ordered && mappings.length > 1" class="ag-floor" data-marks>
        <button
          type="button" draggable="true" class="btn btn-secondary cursor-grab"
          :aria-label="t('admin.settings.globalReasoning.drag')"
          :title="t('admin.settings.globalReasoning.drag')"
          @dragstart="startDrag(group.id, $event)" @dragend="draggedGroup = null"
        ><Icon name="menu" size="sm" aria-hidden="true" /></button>
        <button
          type="button" class="btn btn-secondary" :disabled="groupIndex === 0"
          :aria-label="t('admin.settings.globalReasoning.moveUp')"
          @click="moveGroup(groupIndex, groupIndex - 1)"
        ><Icon name="arrowUp" size="sm" aria-hidden="true" /></button>
        <button
          type="button" class="btn btn-secondary" :disabled="groupIndex === mappings.length - 1"
          :aria-label="t('admin.settings.globalReasoning.moveDown')"
          @click="moveGroup(groupIndex, groupIndex + 1)"
        ><Icon name="arrowDown" size="sm" aria-hidden="true" /></button>
      </div>
      <FieldBand :rooms="2" :index="groupIndex + 1" :remove-label="t('admin.groups.form.removeReasoningEffortMapping')" @remove="removeGroup(group.id)">
        <FieldRoom
          :label="t('admin.groups.form.reasoningEffortMatchType')"
          :control-id="`${idPrefix}-${group.id}-match-type`"
          :error="showValidation && groupErrors(group.id).match_type ? mappingErrorText(groupErrors(group.id).match_type) : undefined"
        >
          <Select
            :id="`${idPrefix}-${group.id}-match-type`"
            :model-value="group.match_type"
            :options="matchTypeOptions"
            :placeholder="t('admin.groups.form.reasoningEffortMatchTypePlaceholder')"
            :aria-label="t('admin.groups.form.reasoningEffortMatchType')"
            :searchable="false"
            clearable
            @update:model-value="updateGroup(group.id, 'match_type', $event)"
          />
        </FieldRoom>
        <FieldRoom :label="t('admin.groups.form.reasoningEffortModel')" :control-id="`${idPrefix}-${group.id}-model`">
          <input
            :id="`${idPrefix}-${group.id}-model`"
            :value="group.model"
            type="text"
            maxlength="200"
            autocomplete="off"
            class="input"
            :placeholder="t('admin.groups.form.reasoningEffortModelPlaceholder')"
            :aria-label="t('admin.groups.form.reasoningEffortModel')"
            @input="onModelInput(group.id, $event)"
          />
        </FieldRoom>
      </FieldBand>
      <p v-if="showValidation && groupErrors(group.id).duplicateScope" class="reasoning-error" role="alert">{{ mappingErrorText(groupErrors(group.id).duplicateScope) }}</p>
      <FieldBand
        v-for="(pair, pairIndex) in group.pairs"
        :key="pair.id"
        :rooms="2"
        :index="`${groupIndex + 1}.${pairIndex + 1}`"
        :headed="pairIndex > 0"
        :remove-label="t('admin.groups.form.removeReasoningEffortPair')"
        @remove="removePair(group.id, pair.id)"
      >
        <FieldRoom
          :label="t('admin.groups.form.reasoningEffortFrom')"
          :control-id="`${idPrefix}-${pair.id}-from`"
          :error="showValidation && pairErrors(pair.id).from ? mappingErrorText(pairErrors(pair.id).from) : undefined"
        >
          <Select
            :id="`${idPrefix}-${pair.id}-from`"
            :model-value="pair.from"
            :options="reasoningEffortSourceOptions"
            :placeholder="t('admin.groups.form.reasoningEffortFromPlaceholder')"
            :aria-label="t('admin.groups.form.reasoningEffortFrom')"
            :searchable="false"
            clearable
            @update:model-value="updatePair(group.id, pair.id, 'from', $event)"
          />
        </FieldRoom>
        <FieldRoom
          :label="t('admin.groups.form.reasoningEffortTo')"
          :control-id="`${idPrefix}-${pair.id}-to`"
          :error="showValidation && pairErrors(pair.id).to ? mappingErrorText(pairErrors(pair.id).to) : undefined"
        >
          <Select
            :id="`${idPrefix}-${pair.id}-to`"
            :model-value="pair.to"
            :options="reasoningEffortTargetOptions"
            :placeholder="t('admin.groups.form.reasoningEffortToPlaceholder')"
            :aria-label="t('admin.groups.form.reasoningEffortTo')"
            :searchable="false"
            clearable
            @update:model-value="updatePair(group.id, pair.id, 'to', $event)"
          />
        </FieldRoom>
      </FieldBand>
      <div class="ag-floor">
        <button type="button" class="btn btn-secondary" @click="addPair(group.id)"><Icon name="plus" size="sm" aria-hidden="true" />{{ t("admin.groups.form.addReasoningEffortPair") }}</button>
      </div>
    </div>

    <!-- How a mapping is chosen is said where one is added. -->
    <div class="reasoning-add">
      <div class="ag-floor">
        <button type="button" class="btn btn-secondary" @click="addGroup"><Icon name="plus" size="sm" aria-hidden="true" />{{ t("admin.groups.form.addReasoningEffortMapping") }}</button>
      </div>
      <p class="input-hint">{{ hint || t("admin.groups.form.reasoningEffortMappingsHint") }}</p>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import type { GroupPlatform } from "@/types";
import Icon from "@/components/icons/Icon.vue";
import Select from "@/components/common/Select.vue";
import TitleCard from "@/components/common/TitleCard.vue";
import FieldBand from "@/components/admin/channel/FieldBand.vue";
import FieldRoom from "@/components/admin/channel/FieldRoom.vue";
import {
  createReasoningEffortMappingPair,
  createReasoningEffortMappingRow,
  normalizeReasoningEffortMatchType,
  reasoningEffortOptionsForPlatform,
  reasoningEffortSourceOptionsForPlatform,
  reasoningEffortTargetOptionsForPlatform,
  reasoningEffortMappingDeny,
  reasoningEffortOverLimitDeny,
  reasoningEffortOverLimitDowngrade,
  validateReasoningEffortMappings,
  type ReasoningEffortMappingErrorCode,
  type ReasoningEffortMappingRow,
} from "@/views/admin/groupsReasoningEffort";

const props = defineProps<{
  idPrefix: string;
  platform: GroupPlatform;
  maxEffort: string;
  overLimit: string;
  mappings: ReasoningEffortMappingRow[];
  mappingsOnly?: boolean;
  ordered?: boolean;
  title?: string;
  hint?: string;
}>();

const emit = defineEmits<{
  (event: "update:maxEffort", value: string): void;
  (event: "update:overLimit", value: string): void;
  (event: "update:mappings", value: ReasoningEffortMappingRow[]): void;
}>();

const { t } = useI18n();
const showValidation = ref(false);
const draggedGroup = ref<string | null>(null);
const reasoningEffortOptions = computed(() =>
  reasoningEffortOptionsForPlatform(props.platform),
);
const reasoningEffortSourceOptions = computed(() =>
  reasoningEffortSourceOptionsForPlatform(props.platform),
);
const reasoningEffortTargetOptions = computed(() =>
  reasoningEffortTargetOptionsForPlatform(props.platform).map((option) =>
    option.value === reasoningEffortMappingDeny
      ? {
          ...option,
          label: t("admin.groups.form.reasoningEffortToDeny"),
        }
      : option,
  ),
);
const matchTypeOptions = computed(() => [
  {
    value: "exact",
    label: t("admin.groups.form.reasoningEffortMatchExact"),
  },
  {
    value: "prefix",
    label: t("admin.groups.form.reasoningEffortMatchPrefix"),
  },
  {
    value: "suffix",
    label: t("admin.groups.form.reasoningEffortMatchSuffix"),
  },
]);
const overLimitOptions = computed(() => [
  {
    value: reasoningEffortOverLimitDowngrade,
    label: t("admin.groups.form.maxReasoningEffortOverLimitDowngrade"),
  },
  {
    value: reasoningEffortOverLimitDeny,
    label: t("admin.groups.form.maxReasoningEffortOverLimitDeny"),
  },
]);
const validationErrors = computed(() =>
  validateReasoningEffortMappings(props.mappings, props.platform, props.ordered),
);

const moveGroup = (from: number, to: number) => {
  if (from < 0 || to < 0 || to >= props.mappings.length || from === to) return;
  const next = [...props.mappings];
  const [group] = next.splice(from, 1);
  next.splice(to, 0, group);
  emit('update:mappings', next);
};

const startDrag = (id: string, event: DragEvent) => {
  draggedGroup.value = id;
  event.dataTransfer?.setData('text/plain', id);
  if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
};

const dropGroup = (index: number, event: DragEvent) => {
  if (!props.ordered || draggedGroup.value === null) return;
  event.preventDefault();
  moveGroup(props.mappings.findIndex((group) => group.id === draggedGroup.value), index);
  draggedGroup.value = null;
};

const asString = (value: string | number | boolean | null): string =>
  value == null ? "" : String(value);

const groupErrors = (id: string) => validationErrors.value[id] ?? {};
const pairErrors = (id: string) => validationErrors.value[id] ?? {};

const updateMaxEffort = (value: string | number | boolean | null) => {
  emit("update:maxEffort", asString(value));
};

const updateOverLimit = (value: string | number | boolean | null) => {
  emit(
    "update:overLimit",
    asString(value) || reasoningEffortOverLimitDowngrade,
  );
};

const updateGroup = (
  id: string,
  field: "match_type" | "model",
  value: string | number | boolean | null,
) => {
  const nextValue =
    field === "match_type"
      ? normalizeReasoningEffortMatchType(asString(value))
      : asString(value);
  emit(
    "update:mappings",
    props.mappings.map((group) =>
      group.id === id ? { ...group, [field]: nextValue } : group,
    ),
  );
};

const onModelInput = (id: string, event: Event) => {
  const target = event.target as HTMLInputElement | null;
  updateGroup(id, "model", target?.value ?? "");
};

const updatePair = (
  groupId: string,
  pairId: string,
  field: "from" | "to",
  value: string | number | boolean | null,
) => {
  emit(
    "update:mappings",
    props.mappings.map((group) =>
      group.id === groupId
        ? {
            ...group,
            pairs: group.pairs.map((pair) =>
              pair.id === pairId ? { ...pair, [field]: asString(value) } : pair,
            ),
          }
        : group,
    ),
  );
};

const addGroup = () => {
  emit("update:mappings", [
    ...props.mappings,
    createReasoningEffortMappingRow(),
  ]);
};

const removeGroup = (id: string) => {
  emit(
    "update:mappings",
    props.mappings.filter((group) => group.id !== id),
  );
};

const addPair = (groupId: string) => {
  emit(
    "update:mappings",
    props.mappings.map((group) =>
      group.id === groupId
        ? { ...group, pairs: [...group.pairs, createReasoningEffortMappingPair()] }
        : group,
    ),
  );
};

const removePair = (groupId: string, pairId: string) => {
  emit(
    "update:mappings",
    props.mappings.flatMap((group) => {
      if (group.id !== groupId) return [group];
      const pairs = group.pairs.filter((pair) => pair.id !== pairId);
      return pairs.length > 0 ? [{ ...group, pairs }] : [];
    }),
  );
};

const mappingErrorText = (
  code: ReasoningEffortMappingErrorCode | undefined,
): string => (code ? t(`admin.groups.form.${code}`) : "");

const validate = (): boolean => {
  showValidation.value = true;
  return Object.keys(validationErrors.value).length === 0;
};

const resetValidation = () => {
  showValidation.value = false;
};

defineExpose({ validate, resetValidation });
</script>

<style scoped>
/* On a page of its own it needs its own frame; in a dialog the dialog is the frame. */
.reasoning-policy { grid-template-rows: none; }
/* The mappings are a part of the section: a soft wall and a lighter name, like every part. */
.reasoning-policy > .ag-title-card ~ .ag-title-card { border-top: var(--ag-line) solid var(--ag-wall) !important; }
:root body .reasoning-policy > .ag-title-card ~ .ag-title-card :deep(h4:not(#ag):not(#ag)) { font-weight: 400; }
:root body .reasoning-mapping:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; background: var(--ag-wall); }
.reasoning-add { position: relative; }
/* Records begin with a line, the first one under its title too. */
.reasoning-mapping + .reasoning-mapping, .reasoning-policy > .ag-title-card + .reasoning-mapping { border-top: var(--ag-line) solid var(--ag-wall) !important; }
:root body .reasoning-policy .ag-floor:not(#ag) { margin: 0; }
:root body .reasoning-policy .ag-floor[data-marks]:not(#ag) { padding-block: var(--ag-space-05); }
/* The two ways to add stand 16px apart. */
:root body .reasoning-mapping > .ag-floor:last-child:not(#ag) { padding-bottom: var(--ag-space-05); }
:root body .reasoning-mapping + .reasoning-add > .ag-floor:not(#ag):not(#ag):not(#ag) { padding-top: 0; }
/* In a dialog 16px part everything, and the fields over the button keep theirs already. */
:root body .modal-body .reasoning-add > .ag-floor:not(#ag):not(#ag) { padding-block: var(--ag-space-05); }
:root body .modal-body .ag-form + .reasoning-add > .ag-floor:not(#ag):not(#ag):not(#ag) { padding-top: 0; }
:root body .reasoning-error:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-space-05); background: var(--ag-paper); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; color: var(--ag-crit-ink) !important; }
</style>
