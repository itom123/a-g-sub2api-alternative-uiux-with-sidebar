<template>
  <!-- 已登录的模型广场沿用控制台布局，旧 embedded 链接继续兼容。 -->
  <AppLayout v-if="isEmbedded">
    <ModelPlazaContent :response="live.catalog" :loading="live.loading && !live.catalog" :error="live.catalogError" embedded />
  </AppLayout>

  <!-- 独立形态:自带导航条(logo/站名 + 登录/回后台) -->
  <div v-else class="min-h-screen model-plaza-public">
    <PlazaNavBar />
    <main class="ag-page px-5 py-8 sm:px-8">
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
