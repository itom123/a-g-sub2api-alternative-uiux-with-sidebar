<template>
  <SetSection v-if="attributes.length > 0" :title="title" :level="4">
    <div v-for="attr in attributes" :key="attr.id" :class="{ 'ag-wide': wideFields.has(attr.id) }">
      <label :for="attr.type === 'multi_select' ? undefined : `${fieldId}-attribute-${attr.id}`" :id="`${fieldId}-label-${attr.id}`" class="input-label">
        {{ attr.name }}<span v-if="attr.required" aria-hidden="true"> *</span>
      </label>

      <!-- Text Input -->
      <input
        :id="`${fieldId}-attribute-${attr.id}`"
        v-if="attr.type === 'text' || attr.type === 'email' || attr.type === 'url'"
        v-model="localValues[attr.id]"
        :type="attr.type === 'text' ? 'text' : attr.type"
        :required="attr.required"
        :placeholder="attr.placeholder"
        class="input"
        @input="emitChange"
      />

      <!-- Number Input -->
      <input
        :id="`${fieldId}-attribute-${attr.id}`"
        v-else-if="attr.type === 'number'"
        :value="localValues[attr.id]"
        type="number"
        :required="attr.required"
        :placeholder="attr.placeholder"
        :min="attr.validation?.min"
        :max="attr.validation?.max"
        class="input"
        @input="localValues[attr.id] = ($event.target as HTMLInputElement).value; emitChange()"
      />

      <!-- Date Input -->
      <input
        :id="`${fieldId}-attribute-${attr.id}`"
        v-else-if="attr.type === 'date'"
        v-model="localValues[attr.id]"
        type="date"
        :required="attr.required"
        class="input"
        @input="emitChange"
      />

      <!-- Textarea -->
      <textarea
        :id="`${fieldId}-attribute-${attr.id}`"
        v-else-if="attr.type === 'textarea'"
        v-model="localValues[attr.id]"
        :required="attr.required"
        :placeholder="attr.placeholder"
        rows="2"
        class="input"
        @input="emitChange"
      />

      <!-- Select -->
      <Select
        :id="`${fieldId}-attribute-${attr.id}`"
        v-else-if="attr.type === 'select'"
        v-model="localValues[attr.id]"
        :options="attr.options || []"
        @change="emitChange"
      />

      <!-- Multi-Select: the options share one field, a room each -->
      <div v-else-if="attr.type === 'multi_select'" role="group" :aria-labelledby="`${fieldId}-label-${attr.id}`" class="ag-attribute-options">
        <label v-for="opt in attr.options" :key="opt.value">
          <input
            type="checkbox"
            :value="opt.value"
            :checked="isOptionSelected(attr.id, opt.value)"
            @change="toggleMultiSelectOption(attr.id, opt.value)"
          />
          <span>{{ opt.label }}</span>
        </label>
      </div>

      <!-- Description -->
      <p v-if="attr.description" class="input-hint">{{ attr.description }}</p>
    </div>
  </SetSection>

  <!-- Loading State -->
  <div v-else-if="loading" class="flex min-h-12 items-center justify-center">
    <Icon name="loading" size="md" class="animate-spin" aria-hidden="true" />
  </div>
</template>

<script setup lang="ts">
import Icon from '@/components/icons/Icon.vue'
import { computed, useId, ref, watch, onMounted } from 'vue'
import { adminAPI } from '@/api/admin'
import type { UserAttributeDefinition, UserAttributeValuesMap } from '@/types'
import Select from '@/components/common/Select.vue'
import SetSection from '@/components/common/SetSection.vue'

interface Props {
  /** The section's name in the form around it. */
  title?: string
  userId?: number
  modelValue: UserAttributeValuesMap
}

interface Emits {
  (e: 'update:modelValue', value: UserAttributeValuesMap): void
}

const fieldId = useId()
const props = withDefaults(defineProps<Props>(), { title: '', userId: undefined })
const emit = defineEmits<Emits>()

const loading = ref(false)
const attributes = ref<UserAttributeDefinition[]>([])
/** Fields stand in pairs. A text area, and a field left without a neighbour, take the whole row. */
const wideFields = computed(() => {
  const wide = new Set<number>()
  let waiting: number | undefined
  for (const attr of attributes.value) {
    if (attr.type === 'textarea') {
      wide.add(attr.id)
      if (waiting !== undefined) wide.add(waiting)
      waiting = undefined
    } else waiting = waiting === undefined ? attr.id : undefined
  }
  if (waiting !== undefined) wide.add(waiting)
  return wide
})
const localValues = ref<UserAttributeValuesMap>({})
let requestVersion = 0

const loadAttributes = async () => {
  loading.value = true
  try {
    attributes.value = await adminAPI.userAttributes.listEnabledDefinitions()
  } catch (error) {
    console.error('Failed to load attributes:', error)
  } finally {
    loading.value = false
  }
}

const loadUserValues = async () => {
  if (!props.userId) return
  const version = ++requestVersion

  try {
    const values = await adminAPI.userAttributes.getUserAttributeValues(props.userId)
    if (version !== requestVersion) return
    const valuesMap: UserAttributeValuesMap = {}
    values.forEach(v => {
      valuesMap[v.attribute_id] = v.value
    })
    localValues.value = { ...valuesMap }
    emit('update:modelValue', localValues.value)
  } catch (error) {
    console.error('Failed to load user attribute values:', error)
  }
}

const emitChange = () => {
  emit('update:modelValue', { ...localValues.value })
}

const isOptionSelected = (attrId: number, optionValue: string): boolean => {
  const value = localValues.value[attrId]
  if (!value) return false
  try {
    const arr = JSON.parse(value)
    return Array.isArray(arr) && arr.includes(optionValue)
  } catch {
    return false
  }
}

const toggleMultiSelectOption = (attrId: number, optionValue: string) => {
  let arr: string[] = []
  const value = localValues.value[attrId]
  if (value) {
    try {
      arr = JSON.parse(value)
      if (!Array.isArray(arr)) arr = []
    } catch {
      arr = []
    }
  }

  const index = arr.indexOf(optionValue)
  if (index > -1) {
    arr.splice(index, 1)
  } else {
    arr.push(optionValue)
  }

  localValues.value[attrId] = JSON.stringify(arr)
  emitChange()
}

watch(() => props.modelValue, (newVal) => {
  if (newVal && Object.keys(newVal).length > 0) {
    localValues.value = { ...newVal }
  }
}, { immediate: true })

watch(() => props.userId, (newUserId, _, onCleanup) => {
  onCleanup(() => { requestVersion++ })
  localValues.value = {}
  if (newUserId) {
    loadUserValues()
  }
}, { immediate: true })

onMounted(() => {
  loadAttributes()
})
</script>

<style scoped>
.ag-attribute-options { display: flex; flex-wrap: wrap; gap: 1px; border: 1px solid var(--ag-rule); background: var(--ag-wall); }
.ag-attribute-options > label { display: flex; flex: 1 1 120px; align-items: center; justify-content: center; gap: var(--ag-space-03); min-height: calc(var(--ag-control) - 2px); padding: var(--ag-space-02) var(--ag-space-04); background: var(--ag-paper); cursor: pointer; }
</style>
