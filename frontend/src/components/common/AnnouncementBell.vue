<template>
  <div>
    <!-- 铃铛按钮 -->
    <button
      type="button"
      aria-haspopup="dialog"
      :aria-expanded="isModalOpen"
      :aria-describedby="unreadCount > 0 ? unreadId : undefined"
      @click="openModal"
      class="ag-header-control relative flex h-10 w-10 items-center justify-center"
      :aria-label="t('announcements.title')"
    >
      <Icon name="bell" size="md" />
      <span
        v-if="unreadCount > 0"
        aria-hidden="true"
        class="notice-dot"
      ></span>
      <span v-if="unreadCount > 0" :id="unreadId" class="sr-only">{{ t('announcements.newCount', { count: unreadCount }) }}</span>
    </button>

    <BaseDialog v-if="isModalOpen" :show="isModalOpen" :title="t('announcements.title')" @close="closeModal">
      <div v-if="loading" class="flex justify-center py-8">
        <LoadingSpinner size="3xl" />
      </div>
      <div v-else-if="announcements.length" class="notice-list">
        <button
          v-for="item in announcements"
          :key="item.id"
          type="button"
          aria-haspopup="dialog"
          class="notice-entry"
          @click="openDetail(item)"
        >
          <span class="notice-mark" :data-unread="!item.read_at || undefined"><span v-if="!item.read_at" class="sr-only">{{ t('announcements.unread') }}</span></span>
          <strong>{{ item.title }}</strong>
          <time :datetime="item.created_at">{{ formatRelativeTime(item.created_at) }}</time>
        </button>
      </div>
      <p v-else class="py-8 text-center">{{ t('announcements.empty') }}</p>
      <template v-if="unreadCount > 0" #footer>
        <button type="button" class="btn btn-primary" :disabled="loading" @click="markAllAsRead">{{ t('announcements.markAllRead') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog
      v-if="detailModalOpen && selectedAnnouncement"
      :show="detailModalOpen"
      :title="selectedAnnouncement.title"
      width="wide"
      @close="closeDetail"
    >
      <p class="notice-date"><time :datetime="selectedAnnouncement.created_at">{{ formatRelativeWithDateTime(selectedAnnouncement.created_at) }}</time></p>
      <div class="markdown-body prose prose-sm max-w-none dark:prose-invert" v-html="renderMarkdown(selectedAnnouncement.content)"></div>
      <template #footer>
        <button type="button" class="btn btn-secondary" @click="closeDetail">{{ t('common.close') }}</button>
        <button v-if="!selectedAnnouncement.read_at" type="button" class="btn btn-primary" @click="markAsReadAndClose(selectedAnnouncement.id)">
          {{ t('announcements.markRead') }}
        </button>
      </template>
    </BaseDialog>
  </div>
</template>

<script setup lang="ts">
import LoadingSpinner from '@/components/common/LoadingSpinner.vue'
import { ref, computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { storeToRefs } from 'pinia'
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { useAppStore } from '@/stores/app'
import { useAnnouncementStore } from '@/stores/announcements'
import { formatRelativeTime, formatRelativeWithDateTime } from '@/utils/format'
import type { UserAnnouncement } from '@/types'
import Icon from '@/components/icons/Icon.vue'
import BaseDialog from './BaseDialog.vue'
import '@/styles/announcement-markdown.css'

const { t } = useI18n()
const unreadId = useId()
const appStore = useAppStore()
const announcementStore = useAnnouncementStore()

// Configure marked
marked.setOptions({
  breaks: true,
  gfm: true,
})

// Use store state (storeToRefs for reactivity)
const { announcements, loading } = storeToRefs(announcementStore)
const unreadCount = computed(() => announcementStore.unreadCount)

// Local modal state
const isModalOpen = ref(false)
const detailModalOpen = ref(false)
const selectedAnnouncement = ref<UserAnnouncement | null>(null)

// Methods
function renderMarkdown(content: string): string {
  if (!content) return ''
  const html = marked.parse(content) as string
  return DOMPurify.sanitize(html)
}

function openModal() {
  isModalOpen.value = true
}

function closeModal() {
  isModalOpen.value = false
}

function openDetail(announcement: UserAnnouncement) {
  selectedAnnouncement.value = announcement
  detailModalOpen.value = true
  if (!announcement.read_at) {
    markAsRead(announcement.id)
  }
}

function closeDetail() {
  detailModalOpen.value = false
  selectedAnnouncement.value = null
}

async function markAsRead(id: number) {
  try {
    const marked = await announcementStore.markAsRead(id)
    if (!marked) appStore.showError(t('common.unknownError'))
    return marked
  } catch (err: any) {
    appStore.showError(err?.message || t('common.unknownError'))
    return false
  }
}

async function markAsReadAndClose(id: number) {
  if (!await markAsRead(id)) return
  appStore.showSuccess(t('announcements.markedAsRead'))
  closeDetail()
}

async function markAllAsRead() {
  try {
    await announcementStore.markAllAsRead()
    appStore.showSuccess(t('announcements.allMarkedAsRead'))
  } catch (err: any) {
    appStore.showError(err?.message || t('common.unknownError'))
  }
}
</script>

<style scoped>
/* A new notice: a red square at the bell's corner (signals alert). */
.notice-dot { position: absolute; top: var(--ag-space-03); right: var(--ag-space-03); width: 8px; height: 8px; background: var(--ag-crit); }
/* One notice, one row of 48px (contract: lists): its mark on the left wall, its title, its age on the right wall. The list
   runs from wall to wall of the dialog. */
.notice-list { margin: calc(var(--ag-pad-room) * -1); }
.notice-entry { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto; align-items: center; column-gap: var(--ag-gap-icon); width: 100%; min-height: var(--ag-row-list); padding: var(--ag-space-03) var(--ag-pad-room); text-align: start; overflow-wrap: anywhere; cursor: pointer; transition: background-color var(--ag-fast-01) var(--ag-ease); }
.notice-entry + .notice-entry { border-top: 1px solid var(--ag-wall) !important; }
.notice-entry:is(:hover, :focus-visible) { background: var(--ag-hover); }
.notice-entry:active { background: var(--ag-active); }
.notice-entry:focus-visible { outline: var(--ag-focus) solid var(--ag-ink) !important; outline-offset: -4px; }
.notice-mark { width: 8px; height: 8px; border: 1px solid currentColor; }
.notice-mark[data-unread] { background: currentColor; }
.notice-entry > strong { font-weight: 600; }
.notice-entry > time { padding-inline-start: var(--ag-space-03); }
.notice-entry > time, .notice-date { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent); }
.notice-date { margin: 0 0 var(--ag-space-05); text-align: center; }
</style>
