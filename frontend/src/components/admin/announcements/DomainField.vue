<template>
  <input v-model="text" type="text" class="input" placeholder="example.com" autocomplete="off" @input="domains = readDomains(text)" />
</template>

<script setup lang="ts">
import { ref, watch } from 'vue'
import { readDomains } from './targeting'

const domains = defineModel<string[]>({ required: true })
// What is typed stays as it is typed; only the domains in it are handed on.
const text = ref(domains.value.join(', '))
watch(domains, (next) => { if (next.join() !== readDomains(text.value).join()) text.value = next.join(', ') })
</script>
