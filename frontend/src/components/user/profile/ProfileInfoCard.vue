<template>
  <!-- The person is the page's star: portrait, name and one button on the axis, in a frame inside the frame. Four figures
       stand under it in quarters, then the ways to sign in, one line each. Portrait and name are changed in one dialog. -->
  <div class="ag-sections" data-testid="profile-main-column">
    <section data-testid="profile-overview-hero" class="ag-star profile-star" :aria-labelledby="nameId">
      <p class="account-caption">{{ user?.role === 'admin' ? t('profile.administrator') : t('profile.user') }}</p>
      <ProfilePortrait :src="avatarUrl" :name="displayName" />
      <h2 :id="nameId">{{ displayName }}</h2>
      <div data-testid="profile-side-column" class="profile-sources">
        <p v-for="hint in sourceHints" :key="hint.key" class="account-caption">{{ hint.text }}</p>
      </div>
      <button type="button" class="btn btn-primary" data-span="quarter" data-testid="profile-edit" aria-haspopup="dialog" @click="editing = true">
        {{ t('profile.editProfile') }}
      </button>
    </section>

    <dl class="ag-rooms ag-figures" data-pair style="--ag-rooms: 4">
      <div v-for="item in overviewReadings" :key="item.testId" class="reading-cell" :data-testid="item.testId">
        <dt>{{ item.label }}</dt>
        <dd :style="{ '--ag-digits': String(item.value).length }"><span :class="item.className">{{ item.value }}</span></dd>
      </div>
    </dl>

    <ProfileIdentityBindingsSection
      data-testid="profile-auth-bindings-panel"
      :user="user"
      :linuxdo-enabled="linuxdoEnabled"
      :dingtalk-enabled="dingtalkEnabled"
      :oidc-enabled="oidcEnabled"
      :oidc-provider-name="oidcProviderName"
      :wechat-enabled="wechatEnabled"
      :wechat-open-enabled="wechatOpenEnabled"
      :wechat-mp-enabled="wechatMpEnabled"
      compact
    />

    <BaseDialog :show="editing" :title="t('profile.editProfile')" width="narrow" @close="editing = false">
      <div class="ag-sections" data-testid="profile-basics-panel">
        <ProfileAvatarCard :user="user" />
        <ProfileEditForm :initial-username="user?.username || ''" />
      </div>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import { formatCny, groupReading } from '@/utils/currency'

import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import BaseDialog from '@/components/common/BaseDialog.vue'
import ProfileAvatarCard from '@/components/user/profile/ProfileAvatarCard.vue'
import ProfileEditForm from '@/components/user/profile/ProfileEditForm.vue'
import ProfileIdentityBindingsSection from '@/components/user/profile/ProfileIdentityBindingsSection.vue'
import ProfilePortrait from '@/components/user/profile/ProfilePortrait.vue'
import type { User, UserAuthProvider, UserProfileSourceContext } from '@/types'

const props = withDefaults(defineProps<{
  user: User | null
  linuxdoEnabled?: boolean
  dingtalkEnabled?: boolean
  oidcEnabled?: boolean
  oidcProviderName?: string
  wechatEnabled?: boolean
  wechatOpenEnabled?: boolean
  wechatMpEnabled?: boolean
}>(), {
  linuxdoEnabled: false,
  dingtalkEnabled: false,
  oidcEnabled: false,
  oidcProviderName: 'OIDC',
  wechatEnabled: false,
  wechatOpenEnabled: undefined,
  wechatMpEnabled: undefined,
})

const { t, locale } = useI18n()
const nameId = useId()
const editing = ref(false)

const avatarUrl = computed(() => props.user?.avatar_url?.trim() || '')
const displayName = computed(() => props.user?.username?.trim() || props.user?.email?.trim() || t('profile.user'))
const memberSinceLabel = computed(() => {
  const raw = props.user?.created_at?.trim()
  if (!raw) {
    return '—'
  }

  const date = new Date(raw)
  if (Number.isNaN(date.getTime())) {
    return '—'
  }

  return new Intl.DateTimeFormat(locale.value, {
    year: 'numeric',
    month: 'short',
  }).format(date)
})

const providerLabels = computed<Record<UserAuthProvider, string>>(() => ({
  email: t('profile.authBindings.providers.email'),
  linuxdo: t('profile.authBindings.providers.linuxdo'),
  dingtalk: t('profile.authBindings.providers.dingtalk'),
  oidc: t('profile.authBindings.providers.oidc', { providerName: props.oidcProviderName }),
  wechat: t('profile.authBindings.providers.wechat'),
  github: 'GitHub',
  google: 'Google'
}))

const overviewReadings = computed(() => [
  {
    testId: 'profile-overview-metric-balance',
    label: t('profile.accountBalance'),
    value: groupReading(formatCny(props.user?.balance || 0, 2)),
    className: 'ag-reading-number'
  },
  {
    testId: 'profile-overview-metric-concurrency',
    label: t('profile.concurrencyLimit'),
    value: props.user?.concurrency || 0,
    className: 'ag-reading-number'
  },
  {
    testId: 'profile-overview-metric-member-since',
    label: t('profile.memberSince'),
    value: memberSinceLabel.value,
    className: undefined
  },
  {
    testId: 'profile-overview-metric-status',
    label: t('profile.status'),
    value: props.user?.status === 'active' ? t('common.active') : t('common.disabled'),
    className: undefined
  }
])

function normalizeProvider(value: string): UserAuthProvider | null {
  const normalized = value.trim().toLowerCase()
  if (
    normalized === 'email' ||
    normalized === 'linuxdo' ||
    normalized === 'dingtalk' ||
    normalized === 'wechat' ||
    normalized === 'github' ||
    normalized === 'google'
  ) {
    return normalized
  }
  if (normalized === 'oidc' || normalized.startsWith('oidc:') || normalized.startsWith('oidc/')) {
    return 'oidc'
  }
  return null
}

function readObjectString(source: Record<string, unknown>, ...keys: string[]): string {
  for (const key of keys) {
    const value = source[key]
    if (typeof value === 'string' && value.trim()) {
      return value.trim()
    }
  }
  return ''
}

function resolveThirdPartySource(
  rawSource: string | UserProfileSourceContext | null | undefined
): { provider: UserAuthProvider; label: string } | null {
  if (!rawSource) {
    return null
  }

  if (typeof rawSource === 'string') {
    const provider = normalizeProvider(rawSource)
    if (!provider || provider === 'email') {
      return null
    }
    return {
      provider,
      label: providerLabels.value[provider]
    }
  }

  const sourceRecord = rawSource as Record<string, unknown>
  const provider = normalizeProvider(
    readObjectString(sourceRecord, 'provider', 'source', 'provider_type', 'auth_provider')
  )
  if (!provider || provider === 'email') {
    return null
  }

  const explicitLabel = readObjectString(
    sourceRecord,
    'provider_label',
    'label',
    'provider_name',
    'providerName'
  )

  return {
    provider,
    label: explicitLabel || providerLabels.value[provider]
  }
}

const sourceHints = computed(() => {
  const currentUser = props.user
  if (!currentUser) {
    return []
  }

  const hints: Array<{ key: string; text: string }> = []
  const avatarSource = resolveThirdPartySource(
    currentUser.profile_sources?.avatar ?? currentUser.avatar_source
  )
  const usernameSource = resolveThirdPartySource(
    currentUser.profile_sources?.username ??
      currentUser.profile_sources?.display_name ??
      currentUser.profile_sources?.nickname ??
      currentUser.display_name_source ??
      currentUser.username_source ??
      currentUser.nickname_source
  )

  if (avatarSource) {
    hints.push({
      key: 'avatar',
      text: t('profile.authBindings.source.avatar', { providerName: avatarSource.label })
    })
  }

  if (usernameSource) {
    hints.push({
      key: 'username',
      text: t('profile.authBindings.source.username', { providerName: usernameSource.label })
    })
  }

  return hints
})
</script>

<style scoped>
:root body .profile-star > h2:not(#ag) { margin: 0; font-size: var(--ag-type-hero); font-weight: 600; line-height: var(--ag-lead-hero); text-wrap: balance; }
.profile-star > :deep(.profile-portrait) { max-width: none; }
.profile-sources { display: grid; gap: var(--ag-space-02); text-wrap: balance; }
.profile-sources:empty { display: none; }
:root body .profile-star > .btn:not(#ag) { justify-content: center; height: var(--ag-band); }
/* A balance of any length stays on one line in its quarter. */
.ag-figures dd { container-type: inline-size; width: 100%; }
:root body .ag-figures .ag-reading-number:not(#ag) { font-size: clamp(var(--ag-type-caption), 160cqi / var(--ag-digits), var(--ag-type-heading)); white-space: nowrap; }
@media (max-width: 359px) { :root body .ag-figures > div:not(#ag) { padding-inline: var(--ag-space-02); } }
@media (max-width: 767px) {
  :root body .profile-star > h2:not(#ag) { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); }
  :root body .ag-figures .ag-reading-number:not(#ag) { font-size: clamp(var(--ag-type-caption), 160cqi / var(--ag-digits), var(--ag-type-title)); }
}
</style>
