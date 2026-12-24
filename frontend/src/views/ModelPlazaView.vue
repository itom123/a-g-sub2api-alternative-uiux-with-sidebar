<template>
  <!-- 已登录的模型广场沿用控制台布局，旧 embedded 链接继续兼容。 -->
  <AppLayout v-if="isEmbedded">
    <ModelPlazaContent :response="live.catalog" :loading="live.loading && !live.catalog" :error="live.catalogError" embedded />
  </AppLayout>

  <!-- 访客形态:没有侧栏,页头与正文用同一外框、同一中轴 -->
  <div v-else class="ag-shell model-plaza-public min-h-screen" data-zone="connect">
    <PlazaNavBar />
    <main class="ag-workspace p-4 md:p-6">
      <ModelPlazaContent :response="live.catalog" :loading="live.loading && !live.catalog" :error="live.catalogError" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useLivePricingCatalog } from '@/composables/useLivePricingCatalog'
import AppLayout from '@/components/layout/AppLayout.vue'
import PlazaNavBar from '@/components/modelPlaza/PlazaNavBar.vue'
import ModelPlazaContent from '@/components/modelPlaza/ModelPlazaContent.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const appStore = useAppStore()
const authStore = useAuthStore()

// 分享给未登录访客的链接保留公开导航；登录后统一使用控制台。
const isEmbedded = computed(() => authStore.isAuthenticated)

const live = useLivePricingCatalog()
onMounted(() => { void appStore.fetchPublicSettings() })
</script>
<style scoped>
.model-plaza-public { background: var(--ag-paper); color: var(--ag-ink); }
</style>
