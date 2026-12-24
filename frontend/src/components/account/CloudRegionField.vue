<template>
  <label :for="id" class="input-label">{{ label }}</label>
  <template v-if="editable">
    <input
      :id="id"
      v-model="model"
      :list="id + '-list'"
      :aria-describedby="id + '-hint'"
      type="text"
      class="input"
      placeholder="us-east-1"
      spellcheck="false"
    />
    <datalist :id="id + '-list'">
      <option v-for="item in regions" :key="item.value" :value="item.value" :label="item.name" />
    </datalist>
    <p :id="id + '-hint'" class="input-hint">{{ t('admin.accounts.bedrockRegionHint') }}</p>
  </template>
  <template v-else>
    <Select
      :id="id"
      v-model="model"
      class="ag-select-full"
      :options="options"
      :aria-label="label"
      searchable
      :search-placeholder="t('admin.accounts.regionSearch')"
      :aria-describedby="service === 'vertex' ? id + '-hint' : undefined"
    >
      <template #selected="{ option }">
        <span class="region-caption">
          <span>{{ model }}</span>
          <span v-if="option?.name">{{ option.name }}</span>
        </span>
      </template>
      <template #option="{ option, selected }">
        <span v-if="option.kind === 'group'">{{ option.label }}</span>
        <span v-else class="region-caption">
          <span>{{ option.value }}</span>
          <span>{{ option.name }}</span>
        </span>
        <Icon v-if="selected" name="check" size="sm" class="shrink-0" />
      </template>
    </Select>
    <p v-if="service === 'vertex'" :id="id + '-hint'" class="input-hint">
      {{ t('admin.accounts.vertexLocationHint') }}
    </p>
  </template>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import Icon from '@/components/icons/Icon.vue'
import { BEDROCK_REGION_OPTIONS, VERTEX_LOCATION_OPTIONS } from '@/constants/account'

const props = defineProps<{ id: string; service: 'vertex' | 'bedrock'; editable?: boolean }>()
const model = defineModel<string>({ required: true })
const { t } = useI18n()
const label = computed(() => t(props.service === 'vertex' ? 'admin.accounts.vertexLocation' : 'admin.accounts.bedrockRegion'))

// Keep the code and place together in search. Only the code goes to the API.
const groups = computed(() => {
  const areas = props.service === 'vertex' ? VERTEX_LOCATION_OPTIONS : BEDROCK_REGION_OPTIONS
  return areas.map(({ key, regions }) => {
    const area = t('admin.accounts.regionAreas.' + key)
    const items = regions.map(value => {
      const name = t('admin.accounts.' + props.service + 'Regions.' + value)
      return { value, name, label: value + ' ' + name, description: area }
    })
    return { key, area, items }
  })
})
const regions = computed(() => groups.value.flatMap(group => group.items))
const options = computed(() => groups.value.flatMap<SelectOption>(({ key, area, items }) => [
  { kind: 'group', value: 'area-' + key, label: area, disabled: true },
  ...items
]))
</script>

<style scoped>
.region-caption {
  display: flex;
  flex: 1;
  flex-wrap: wrap;
  column-gap: var(--ag-space-04);
  min-width: 0;
  text-align: start;
  overflow-wrap: anywhere;
}
.region-caption > :first-child { font-weight: 600; }
</style>
