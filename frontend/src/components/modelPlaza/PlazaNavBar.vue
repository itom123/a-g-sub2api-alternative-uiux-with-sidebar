<template>
  <!-- The visitor's header is the product's own: the mark on the left wall, the page's name on the axis of the frame below
       it, the tools and the way in on the right wall. -->
  <header class="ag-app-header ag-public-header glass sticky top-0 z-30 border-y border-gray-200/50 dark:border-dark-700/50">
    <div class="ag-header-content flex items-center justify-between gap-3 px-4 md:px-6">
      <div class="ag-header-actions ag-header-lead">
        <RouterLink to="/home" class="plaza-home">
          <template v-if="settings">
            <!-- The mark is the letters AG: no wordmark beside it (owner, 6 December 2026); the name stays for screen readers. -->
            <AgGlitchMark class="flex-shrink-0" :size="36" :label="siteName" />
            <span class="sr-only">{{ siteName }}</span>
          </template>
          <span v-else class="plaza-home-wait" aria-hidden="true"></span>
        </RouterLink>
      </div>
      <div class="ag-header-location min-w-0">
        <div class="ag-breadcrumb"><h1 class="ag-breadcrumb-page">{{ t('modelPlaza.title') }}</h1></div>
      </div>
      <div class="ag-header-actions flex min-w-0 items-center justify-end">
        <CurrencyMenu />
        <ThemeToggle />
        <!-- 右:登录 / 回到后台 -->
        <RouterLink v-if="isAuthenticated" :to="backTarget" class="btn btn-primary">{{ t('modelPlaza.nav.backToDashboard') }}</RouterLink>
        <RouterLink v-else :to="{ path: '/login', query: { redirect: '/model-plaza' } }" class="btn btn-primary">{{ t('modelPlaza.nav.login') }}</RouterLink>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import CurrencyMenu from '@/components/common/CurrencyMenu.vue'
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'
import { DEFAULT_SITE_NAME } from '@/utils/branding'

const { t } = useI18n()
const appStore = useAppStore()
const authStore = useAuthStore()

const settings = computed(() => appStore.cachedPublicSettings)
const siteName = computed(() => settings.value?.site_name || DEFAULT_SITE_NAME)
const isAuthenticated = computed(() => authStore.isAuthenticated)
const backTarget = computed(() => (authStore.isAdmin ? '/admin/dashboard' : '/dashboard'))
</script>

<style scoped>
.plaza-home { display: inline-flex; align-items: center; min-height: var(--ag-control); }
.plaza-home-wait { width: 36px; height: 36px; background: var(--ag-paper-2); }
:root body .ag-public-header .btn-primary:not(#ag) { white-space: nowrap; }
:root body .ag-public-header .ag-theme-toggle:not(#ag) { width: var(--ag-control); border: 0 !important; background: transparent !important; color: var(--ag-ink) !important; }
</style>
