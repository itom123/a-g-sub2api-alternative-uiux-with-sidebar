<template>
  <div class="ag-landing">
    <!-- A title card across the page: the language and the theme in the outer left room, the mark on the axis; the model
         plaza (while a visitor may see it) and the way in share the right room. -->
    <header class="ag-landing-nav">
      <nav :aria-label="t('ipCheck.siteNav')">
        <div class="ag-landing-tools"><LocaleSwitcher in-place /><ThemeToggle /></div>
        <RouterLink class="ag-brand" to="/home" :aria-label="app.siteName"><AgGlitchMark :size="56" :label="app.siteName" /></RouterLink>
        <div class="ag-landing-ways" :data-plaza="plazaRoom || undefined">
          <!-- The room is kept while the settings load, so the way in does not move when the link arrives. -->
          <template v-if="plazaRoom">
            <RouterLink v-if="app.publicSettingsLoaded" class="btn btn-secondary" to="/model-plaza" data-testid="landing-plaza">{{ t('home.plaza') }}</RouterLink>
            <span v-else aria-hidden="true"></span>
          </template>
          <RouterLink class="btn btn-secondary" :to="entry" data-testid="landing-entry">{{ auth.isAuthenticated ? t('home.dashboard') : t('home.login') }}</RouterLink>
        </div>
      </nav>
    </header>
    <main class="ag-landing-main">
      <IpCheckTerminal :live="auth.isAuthenticated" />
    </main>
    <footer>&copy; {{ year }} {{ app.siteName }}</footer>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AgGlitchMark from '@/components/brand/AgGlitchMark.vue'
import IpCheckTerminal from '@/components/home/IpCheckTerminal.vue'
import LocaleSwitcher from '@/components/common/LocaleSwitcher.vue'
import ThemeToggle from '@/components/common/ThemeToggle.vue'
import { useAppStore } from '@/stores/app'
import { useAuthStore } from '@/stores/auth'

const { t } = useI18n()
const app = useAppStore()
const auth = useAuthStore()
const entry = computed(() => auth.isAuthenticated ? auth.isAdmin ? '/admin/dashboard' : '/dashboard' : '/login')
// The same conditions the router puts on /model-plaza: nothing here leads to a page that would turn the reader away.
const plazaRoom = computed(() => {
  if (!app.publicSettingsLoaded) return true
  const settings = app.cachedPublicSettings
  if (!settings?.model_plaza_enabled) return false
  if (settings.model_plaza_require_auth && !auth.isAuthenticated) return false
  return !app.backendModeEnabled || auth.isAdmin
})
const year = new Date().getFullYear()
</script>
<style scoped>
:global(html:has(.ag-landing)) { scrollbar-gutter: auto; }
.ag-landing { display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh; background: var(--ag-paper); }
.ag-landing-nav { position: sticky; top: 0; z-index: 30; background: var(--ag-paper); }
.ag-landing-nav > nav { --quarter: calc((100% - 3px) / 4); display: grid; grid-template-columns: var(--quarter) minmax(0, 1fr) var(--quarter); gap: 1px; height: 65px; padding-bottom: 1px; background: var(--ag-wall); }
.ag-landing-nav > nav > * { min-width: 0; background: var(--ag-paper); }
:root body .ag-landing-tools:not(#ag) { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1px !important; background: var(--ag-wall); }
:root body .ag-landing-ways:not(#ag) { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px !important; background: var(--ag-wall); }
:root body .ag-landing-ways[data-plaza]:not(#ag) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ag-landing-ways > * { min-width: 0; background: var(--ag-paper); }
:root body .ag-landing-nav .btn:not(#ag) { justify-content: center; width: 100%; min-width: 0; height: 64px; min-height: 0; padding: 0 !important; border: 0 !important; font-size: var(--ag-type-body); white-space: nowrap; }
.ag-landing-nav > nav > .ag-brand { display: grid; place-items: center; }
.ag-landing-main { flex: 1; display: flex; min-width: 0; }
footer { display: grid; place-items: center; min-height: 49px; border-top: 1px solid var(--ag-wall) !important; padding-bottom: env(safe-area-inset-bottom); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
@media (max-width: 767px) {
  /* Two rooms on each side need more than a third: the mark keeps what is left. */
  .ag-landing-nav > nav { --quarter: calc((100% - 2px) * 0.4); height: 57px; }
  :root body .ag-landing-nav .btn:not(#ag) { height: 56px; font-size: var(--ag-type-caption); }
  .ag-brand :deep(svg) { width: 48px; }
}
@media (max-width: 359px) { :root body .ag-landing-tools:not(#ag) { grid-template-columns: minmax(0, 1fr) 40px; } }
</style>
