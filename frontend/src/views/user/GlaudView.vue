<template>
  <AppLayout>
    <GlaudWorkspace v-if="auth.user" :key="auth.user.id" />
  </AppLayout>
</template>

<script setup lang="ts">
import AppLayout from '@/components/layout/AppLayout.vue'
import GlaudWorkspace from '@/components/glaud/GlaudWorkspace.vue'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
</script>
