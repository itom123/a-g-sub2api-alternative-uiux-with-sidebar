<template>
  <a v-if="contact.href" :href="contact.href" target="_blank" rel="noopener noreferrer" class="ag-support-link">{{ contact.label }}<Icon name="externalLink" size="compact" aria-hidden="true" /></a>
  <strong v-else>{{ contact.label }}</strong>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import Icon from '@/components/icons/Icon.vue'
import { supportContact } from '@/utils/supportContact'

const props = defineProps<{ value: string }>()
const contact = computed(() => supportContact(props.value))
</script>

<style scoped>
.ag-support-link { display: inline-flex; align-items: center; gap: var(--ag-gap-icon); font-weight: 600; text-decoration: underline; text-underline-offset: 3px; white-space: nowrap; }
</style>
