<template>
  <!-- The person: their picture, or the first letter of their name on ink. -->
  <img v-if="src" class="profile-portrait" :src="src" :alt="name">
  <span v-else class="profile-portrait" aria-hidden="true">{{ name.charAt(0).toUpperCase() || 'U' }}</span>
</template>

<script setup lang="ts">
defineProps<{ src?: string; name: string }>()
</script>

<style scoped>
.profile-portrait { display: flex; align-items: center; justify-content: center; width: 96px; height: 96px; object-fit: cover; }
:root body span.profile-portrait:not(#ag) { background: var(--ag-ink); color: var(--ag-paper) !important; font-size: var(--ag-type-hero); font-weight: 600; line-height: var(--ag-lead-hero); }
</style>
