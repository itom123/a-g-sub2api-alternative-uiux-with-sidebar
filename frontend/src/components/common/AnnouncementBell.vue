<template>
  <div>
    <!-- 铃铛按钮 -->
    <button
      type="button"
      aria-haspopup="dialog"
      :aria-expanded="isModalOpen"
      :aria-describedby="unreadCount > 0 ? unreadId : undefined"
      @click="openModal"
      class="ag-header-control relative flex h-9 w-9 items-center justify-center"
      :class="{ 'text-blue-600 dark:text-blue-400': unreadCount > 0 }"
      :aria-label="t('announcements.title')"
    >
      <Icon name="bell" size="md" />
      <span
        v-if="unreadCount > 0"
        aria-hidden="true"
        class="absolute right-1 top-1 h-2 w-2 bg-red-500"
      ></span>
      <span v-if="unreadCount > 0" :id="unreadId" class="sr-only">{{ t('announcements.newCount', { count: unreadCount }) }}</span>
    </button>

    <BaseDialog v-if="isModalOpen" :show="isModalOpen" :title="t('announcements.title')" @close="closeModal">
      <div v-if="unreadCount > 0" class="mb-3 flex flex-wrap items-center justify-between gap-3">
        <span>{{ t('announcements.unread') }} · {{ unreadCount }}</span>
        <button type="button" class="btn btn-secondary btn-sm" :disabled="loading" @click="markAllAsRead">
          {{ t('announcements.markAllRead') }}
        </button>
      </div>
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
          <Icon :name="item.read_at ? 'checkCircle' : 'infoCircle'" size="md" />
          <span class="min-w-0">
            <strong class="block">{{ item.title }}</strong>
            <span class="mt-1 flex flex-wrap gap-x-2 text-sm text-gray-500 dark:text-gray-400">
              <time :datetime="item.created_at">{{ formatRelativeTime(item.created_at) }}</time>
              <span v-if="!item.read_at">{{ t('announcements.unread') }}</span>
            </span>
          </span>
          <Icon name="chevronRight" size="sm" />
        </button>
      </div>
      <div v-else class="flex flex-col items-center gap-3 py-8 text-center">
        <Icon name="inbox" size="xl" />
        <strong>{{ t('announcements.empty') }}</strong>
        <p>{{ t('announcements.emptyDescription') }}</p>
      </div>
    </BaseDialog>

    <BaseDialog
      v-if="detailModalOpen && selectedAnnouncement"
      :show="detailModalOpen"
      :title="selectedAnnouncement.title"
      width="wide"
      @close="closeDetail"
    >
      <div class="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500 dark:text-gray-400">
        <time :datetime="selectedAnnouncement.created_at">{{ formatRelativeWithDateTime(selectedAnnouncement.created_at) }}</time>
        <span>{{ selectedAnnouncement.read_at ? t('announcements.read') : t('announcements.unread') }}</span>
      </div>
      <div class="markdown-body prose prose-sm max-w-none dark:prose-invert" v-html="renderMarkdown(selectedAnnouncement.content)"></div>
      <p class="mt-4 text-sm text-gray-500 dark:text-gray-400">
        {{ selectedAnnouncement.read_at ? t('announcements.readStatus') : t('announcements.markReadHint') }}
      </p>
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
.notice-entry {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  width: 100%;
  gap: var(--ag-g-12);
  padding: var(--ag-g-15) var(--ag-g-7);
  text-align: start;
  overflow-wrap: anywhere;
}
.notice-entry + .notice-entry { border-top: 1px solid var(--ag-rule); }
.notice-entry:is(:hover, :focus-visible) { background: var(--ag-paper-2); }
.notice-entry:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
</style>
