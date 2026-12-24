<template>
  <AppLayout>
    <TablePageLayout ref="batchPage" :cards="compactCards" class="batch-page">
      <template #filters>
        <RecordToolbar>
          <template #search>
            <SearchInput
              v-model="filters.taskName"
              :short-prompt="t('common.search')"
              :placeholder="t('batchImage.filters.searchTaskName')"
              class="w-full sm:w-64"
              @search="applyFilters"
            />
          </template>
          <template #primary>
            <button type="button" class="btn btn-primary" @click="openCreateModal">
              <Icon name="plus" size="md" />
              {{ t('batchImage.actions.createJob') }}
            </button>
          </template>
          <template #fields>
            <PhoneFilterDisclosure :active-count="activeBatchFilters">
              <Select v-if="geminiApiKeys.length > 1" :aria-label="t('keys.apiKey')" v-model="filters.apiKeyId" :options="apiKeyFilterOptions" class="w-40" @change="applyFilters" />
              <Select :aria-label="t('common.status')" v-model="filters.status" :options="statusFilterOptions" class="w-44" @change="applyFilters" />
              <Select :aria-label="t('batchImage.columns.downloadStatus')" v-model="filters.downloaded" :options="downloadFilterOptions" class="w-56" @change="applyFilters" />
              <button type="button" class="btn btn-secondary" :disabled="loadingJobs || !(activeBatchFilters || filters.taskName)" @click="resetFilters">
                {{ t('common.reset') }}
              </button>
            </PhoneFilterDisclosure>
          </template>
          <template #tools>
            <button type="button" class="btn btn-secondary" :disabled="loadingKeys || loadingJobs" :title="t('common.refresh')" :aria-label="t('common.refresh')" @click="refreshPage">
              <Icon name="refresh" size="md" :class="loadingKeys || loadingJobs ? 'animate-spin' : ''" />
            </button>
            <button type="button" class="btn btn-secondary" :title="t('batchImage.actions.usageGuide')" :aria-label="t('batchImage.actions.usageGuide')" @click="showGuideModal = true">
              <Icon name="book" size="md" />
              <span class="hidden md:inline">{{ t('batchImage.actions.usageGuide') }}</span>
            </button>
          </template>
        </RecordToolbar>

      </template>

      <template #table>
        <DataTable
          :columns="columns"
          :cards="compactCards"
          :data="visibleBatchJobs"
          :loading="loadingKeys || loadingJobs"
          :error="loadFailed && !visibleBatchJobs.length ? batchImageText('loadJobsFailed') : undefined"
          @retry="refreshPage"
          :expandable-actions="false"
          row-key="id"
          selectable
          :selected-keys="[...selectedJobIds]"
          :selection-label="(row: BatchImageJobRow) => t('batchImage.list.selectJob', { id: jobName(row) })"
          @update:selected-keys="chooseJobs"
        >
          <!-- A job's name opens it; under the name stand its time and, for a job that was retried, its subtasks -->
          <template #cell-id="{ row }">
            <div class="ag-cell-lines">
              <button type="button" class="batch-name" :title="jobName(row)" @click="selectJob(row.id)">{{ jobName(row) }}</button>
              <span v-if="isNamed(row) || row.child_count || row.is_child" class="batch-when">
                <span v-if="isNamed(row)">{{ formatDate(row.created_at) }}</span>
                <span v-if="row.is_child">{{ t('batchImage.list.childBadge') }}</span>
                <button
                  v-if="row.child_count > 0 && !row.is_child"
                  type="button"
                  class="batch-children"
                  :aria-expanded="expandedParentIds.has(row.id)"
                  :title="expandedParentIds.has(row.id) ? t('batchImage.list.collapseChildren') : t('batchImage.list.expandChildren', { n: row.child_count }, row.child_count)"
                  @click.stop="toggleChildRows(row.id)"
                >
                  {{ t('batchImage.list.childCount', { n: row.child_count }, row.child_count) }}
                </button>
              </span>
            </div>
          </template>

          <template #cell-model="{ row, mobile }">
            <div class="ag-cell-lines">
              <span class="batch-line" :title="row.model">{{ row.model }}</span>
              <span v-if="!mobile" class="batch-line" :title="row.api_key_name">{{ row.api_key_name || t('batchImage.list.keyNotRecorded') }}</span>
            </div>
          </template>

          <template #cell-api_key_name="{ value }">
            <span class="batch-line" :title="value">{{ value || t('batchImage.list.keyNotRecorded') }}</span>
          </template>

          <template #cell-status="{ row }">
            <span :class="statusBadgeClass(displayJob(row))" class="badge">{{ statusLabel(displayJob(row)) }}</span>
          </template>

          <template #cell-counts="{ row }">
            <div class="ag-cell-lines batch-counts">
              <span :title="t('batchImage.list.succeeded', { n: displayJob(row).success_count })">{{ displayJob(row).success_count }}/{{ displayJob(row).item_count }}</span>
              <span v-if="displayJob(row).fail_count > 0">{{ t('batchImage.list.failed', { n: displayJob(row).fail_count }) }}</span>
            </div>
          </template>

          <template #cell-cost="{ row }">
            <span class="batch-cost">{{ costLabel(displayJob(row)) }}</span>
          </template>

          <template #cell-downloaded="{ row }">
            <span class="batch-downloaded">{{ row.downloaded_at ? formatDate(row.downloaded_at) : t('batchImage.list.notDownloaded') }}</span>
          </template>

          <template #cell-actions="{ row, mobile }">
            <!-- Groups-standard icon rail (owner, 7 December 2026). More opens the job's own retry / delete menu. In the table
                 each action keeps its place in every row; on a card, where actions are rooms, one that cannot be used has none. -->
            <RowActions
              :mobile="mobile"
              :label="t('common.actions')"
              :actions="[
                { key: 'view', icon: 'eye', label: t(mobile ? 'common.view' : 'batchImage.actions.viewDetail'), onSelect: () => selectJob(row.id) },
                (!mobile || canDownload(row)) && { key: 'download', icon: 'download', label: t(mobile ? 'batchImage.actions.download' : 'batchImage.actions.downloadZip'), busy: isDownloadingJob(row.id), disabled: !canDownload(row) || downloading, onSelect: () => downloadJob(row) },
                (!mobile || canRetry(row) || canDeleteRecord(row)) && { key: 'more', icon: 'more', label: t(mobile ? 'common.more' : 'batchImage.actions.moreActions'), disabled: !canRetry(row) && !canDeleteRecord(row), haspopup: true, expanded: openMoreJobId === row.id, onSelect: (event: MouseEvent) => { event.stopPropagation(); toggleMoreMenu(row, event) } }
              ]"
            />
          </template>

          <template #empty><EmptyState :title="loadFailed ? batchImageText('loadJobsFailed') : t(activeBatchFilters || filters.taskName.trim() ? 'batchImage.list.noMatches' : 'batchImage.list.empty')" /></template>
        </DataTable>
        <SelectionBand v-if="selectedJobIds.size" :label="t('batchImage.list.selectedJobs', { count: selectedJobIds.size }, selectedJobIds.size)" @clear="selectedJobIds = new Set()">
          <button type="button" class="btn btn-secondary" :disabled="bulkDownloading || selectedDownloadableRows.length === 0" @click="downloadSelectedJobs">
            <Icon v-if="bulkDownloading" name="refresh" size="sm" class="animate-spin" />
            {{ t('batchImage.actions.downloadSelected') }}
          </button>
          <button type="button" class="btn btn-danger" :disabled="bulkDeleting || !selectedRows.some(canDeleteRecord)" @click="deleteSelectedJobs">
            <Icon v-if="bulkDeleting" name="refresh" size="sm" class="animate-spin" />
            {{ t('batchImage.actions.deleteRecords') }}
          </button>
        </SelectionBand>
      </template>

      <template #pagination>
        <!-- The service says only whether more follow, so the total is a lower bound until the last page -->
        <Pagination
          v-if="visibleBatchJobs.length > 0 || pagination.page > 1"
          :page="pagination.page"
          :total="knownTotal"
          :total-is-lower-bound="pagination.has_more"
          :page-size="pagination.page_size"
          @update:page="handlePageChange"
          @update:page-size="handlePageSizeChange"
        />
      </template>
    </TablePageLayout>

    <FloatingMenu
      :open="!!openMoreJobId"
      :anchor="moreAnchor"
      :label="t('batchImage.actions.moreActions')"
      :width="224"
      role="menu"
      class="batch-more-menu"
      @update:open="closeMoreMenu"
    >
      <template v-for="job in batchJobs" :key="job.id">
        <template v-if="job.id === openMoreJobId">
          <button v-if="canRetry(job)" type="button" role="menuitem" :disabled="retryingBatchId === job.id" @click="retryFailedJob(job)">
            <Icon name="refresh" size="sm" :class="retryingBatchId === job.id ? 'animate-spin' : ''" />
            {{ t('batchImage.actions.retryFailedItems') }}
          </button>
          <button v-if="canDeleteRecord(job)" type="button" role="menuitem" :disabled="deletingBatchId === job.id" @click="deleteJob(job)">
            <Icon :name="deletingBatchId === job.id ? 'refresh' : 'trash'" size="sm" :class="deletingBatchId === job.id ? 'animate-spin' : ''" />
            {{ t('batchImage.actions.deleteRecords') }}
          </button>
        </template>
      </template>
    </FloatingMenu>

    <FloatingMenu
      :id="fieldId + '-prompt'"
      :open="promptPopover.visible"
      :anchor="promptAnchor"
      :label="t('batchImage.promptPopover.title')"
      :width="440"
      :max-height="270"
      align="start"
      role="group"
      :autofocus="false"
      class="batch-prompt-popover"
      @update:open="closePromptPopover"
      @mouseenter="cancelPromptPopoverClose"
      @mouseleave="schedulePromptPopoverClose"
      @focusin="cancelPromptPopoverClose"
      @focusout="schedulePromptPopoverClose"
    >
      <p class="batch-prompt-text">{{ promptPopover.text }}</p>
      <div class="ag-floor">
        <button ref="copyPromptButton" type="button" class="btn btn-secondary" @click="copyPromptPopover">{{ t('common.copy') }}</button>
      </div>
    </FloatingMenu>

    <BaseDialog :show="!!currentJob" :title="currentJob ? jobName(currentJob) : ''" width="extra-wide" @close="closeDetail">
      <div v-if="currentJob" class="ag-sections">
        <ReadingGrid class="batch-readings" :items="detailReadings" />

        <SetSection :title="t('batchImage.detail.items')" bare>
          <template #right><RefreshButton :loading="refreshing || loadingItems" :disabled="refreshing || loadingItems" @refresh="refreshDetail" /></template>
          <div v-if="items.length" class="batch-items">
            <table>
              <thead>
                <tr>
                  <th scope="col">{{ t('batchImage.detail.customId') }}</th>
                  <th scope="col">{{ t('batchImage.detail.prompt') }}</th>
                  <th scope="col">{{ t('common.status') }}</th>
                  <th scope="col">{{ t('batchImage.detail.preview') }}</th>
                  <th v-if="hasReasons" scope="col">{{ t('batchImage.detail.reason') }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in items" :key="itemPreviewKey(item)" :data-recovered="isRecoveredOriginalFailure(item) || undefined">
                  <td><span class="batch-line" :title="item.custom_id">{{ item.custom_id }}</span></td>
                  <td>
                    <button
                      v-if="item.prompt_preview"
                      type="button"
                      class="batch-prompt-trigger"
                      :data-prompt-key="itemPreviewKey(item)"
                      :aria-expanded="promptPopover.visible && promptPopover.key === itemPreviewKey(item)"
                      :aria-controls="promptPopover.key === itemPreviewKey(item) ? fieldId + '-prompt' : undefined"
                      @pointerenter="schedulePromptPopoverOpen($event, item.prompt_preview || '-')"
                      @pointerleave="schedulePromptPopoverClose"
                      @mouseenter="schedulePromptPopoverOpen($event, item.prompt_preview || '-')"
                      @mouseleave="schedulePromptPopoverClose"
                      @click="activatePrompt($event, item.prompt_preview)"
                      @focus="showPromptPopover($event, item.prompt_preview || '-')"
                      @blur="schedulePromptPopoverClose"
                    >
                      {{ item.prompt_preview }}
                    </button>
                    <template v-else>—</template>
                  </td>
                  <td><span :class="itemDisplayStatusBadgeClass(item)" class="badge">{{ itemDisplayStatusLabel(item) }}</span></td>
                  <td>
                    <button
                      v-if="itemPreviewUrls[itemPreviewKey(item)] && !previewErrorIds.has(itemPreviewKey(item))"
                      type="button"
                      class="batch-preview"
                      :aria-label="t('batchImage.detail.previewZoom', { id: item.custom_id })"
                      :title="t('batchImage.detail.previewZoom', { id: item.custom_id })"
                      @click="openImagePreview(item)"
                    >
                      <img :src="itemPreviewUrls[itemPreviewKey(item)]" alt="" @error="handlePreviewError(itemPreviewKey(item))" />
                    </button>
                    <button
                      v-else-if="canLoadItemPreview(item)"
                      type="button"
                      class="batch-preview"
                      :disabled="previewLoadingIds.has(itemPreviewKey(item))"
                      :aria-label="[previewErrorIds.has(itemPreviewKey(item)) ? t('batchImage.detail.previewReload') : t('batchImage.detail.previewLoad'), item.custom_id].join(' · ')"
                      :title="previewErrorIds.has(itemPreviewKey(item)) ? t('batchImage.detail.previewReload') : t('batchImage.detail.previewLoad')"
                      @click="loadItemPreview(item)"
                    >
                      <Icon :name="previewLoadingIds.has(itemPreviewKey(item)) ? 'refresh' : 'eye'" size="md" :class="previewLoadingIds.has(itemPreviewKey(item)) ? 'animate-spin' : ''" />
                    </button>
                    <span v-else class="batch-preview" :title="item.image_count > 0 ? t('batchImage.detail.previewUnavailable') : t('batchImage.detail.noImage')">—</span>
                  </td>
                  <td v-if="hasReasons" :data-empty="!itemReason(item) || undefined">{{ itemReason(item) || '—' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-else class="ag-room-state" role="status">{{ loadingItems ? t('batchImage.detail.loadingItems') : t('batchImage.detail.noItems') }}</p>
        </SetSection>
      </div>

      <template v-if="hasDetailActions" #footer>
        <div class="batch-detail-actions">
          <button v-if="currentJob && canCancel(currentJob)" type="button" class="btn btn-secondary" :disabled="cancelling" @click="cancelSelected">
            <Icon v-if="cancelling" name="refresh" size="sm" class="mr-2 animate-spin" />
            {{ t('batchImage.actions.cancelJob') }}
          </button>
          <button v-if="currentJob && canRetry(currentJob)" type="button" class="btn btn-secondary" :disabled="retryingBatchId === currentJob.id" @click="retrySelected">
            <Icon v-if="retryingBatchId === currentJob.id" name="refresh" size="sm" class="mr-2 animate-spin" />
            {{ t('batchImage.actions.retryFailedItems') }}
          </button>
          <button v-if="currentJob && canDownload(currentJob)" type="button" class="btn btn-primary" :disabled="downloading" @click="downloadSelected">
            <Icon v-if="isDownloadingJob(currentJob.id)" name="refresh" size="sm" class="mr-2 animate-spin" />
            {{ t('batchImage.actions.downloadZip') }}
          </button>
        </div>
      </template>
    </BaseDialog>

    <BaseDialog :show="!!previewImageItem" :title="previewImageItem?.custom_id || t('batchImage.imagePreview.title')" width="extra-wide" :z-index="60" @close="closeImagePreview">
      <figure class="batch-figure">
        <img v-if="previewImageUrl" :src="previewImageUrl" :alt="previewImageItem?.custom_id || ''" />
        <figcaption>{{ t('batchImage.imagePreview.notice') }}</figcaption>
      </figure>
    </BaseDialog>

    <BaseDialog :show="showCreateModal" :title="t('batchImage.create.title')" width="wide" @close="closeCreateModal">
      <form :id="fieldId + '-create'" @submit.prevent="submitJob">
        <div class="ag-sections">
          <div class="ag-form">
            <div>
              <label :for="`${fieldId}-task-name`" class="input-label">{{ t('batchImage.create.taskName') }}</label>
              <input :id="`${fieldId}-task-name`" v-model="form.taskName" type="text" maxlength="255" class="input" :placeholder="t('batchImage.create.taskNamePlaceholder')" />
            </div>

            <div>
              <label :for="fieldId + '-api-key-id'" class="input-label">{{ t('batchImage.columns.apiKey') }}</label>
              <Select
                :id="fieldId + '-api-key-id'"
                v-model="form.apiKeyId"
                class="ag-select-full"
                :options="createKeyOptions"
                :placeholder="loadingKeys ? t('batchImage.create.loadingKeys') : t('batchImage.create.selectKeyPlaceholder')"
                :disabled="loadingKeys"
              />
              <p v-if="!loadingKeys && geminiApiKeys.length === 0" class="input-hint batch-warn" data-keep>{{ t('batchImage.create.noKeysHint') }}</p>
            </div>

            <div>
              <label :for="fieldId + '-model'" class="input-label">{{ t('batchImage.create.model') }}</label>
              <Select
                :id="fieldId + '-model'"
                v-model="form.model"
                class="ag-select-full"
                :options="availableBatchImageModels"
                :placeholder="batchImageText(loadingModels ? 'loadingModels' : 'noModels')"
                :disabled="loadingModels || !availableBatchImageModels.length"
              />
              <p v-if="modelLoadError" class="input-hint batch-warn" data-keep role="alert">{{ modelLoadError }}</p>
              <p v-else-if="selectedApiKey && !loadingModels && availableBatchImageModels.length === 0" class="input-hint batch-warn" data-keep>{{ batchImageText('noModelsHint') }}</p>
            </div>

            <div>
              <label :for="`${fieldId}-response-mime-type`" class="input-label">{{ t('batchImage.create.outputFormat') }}</label>
              <select :id="`${fieldId}-response-mime-type`" v-model="form.responseMimeType" class="input">
                <option value="image/png">PNG</option>
                <option value="image/jpeg">JPEG</option>
                <option value="image/webp">WebP</option>
              </select>
            </div>
          </div>

          <!-- One prompt at a time: write it, say how many images, attach, add -->
          <SetSection :title="t('batchImage.detail.prompt')">
            <textarea
              :id="fieldId + '-prompt-input'"
              v-model="promptDraft"
              rows="4"
              class="input ag-wide"
              :aria-label="t('batchImage.detail.prompt')"
              :placeholder="t('batchImage.create.promptPlaceholder')"
            />
            <div class="ag-wide batch-prompt-fields">
              <div>
                <label :for="`${fieldId}-custom-id`" class="input-label">{{ t('batchImage.create.customIdPlaceholder') }}</label>
                <input :id="`${fieldId}-custom-id`" v-model="customIdDraft" type="text" maxlength="255" class="input" />
              </div>
              <div>
                <label :for="`${fieldId}-output-count`" class="input-label">{{ t('batchImage.create.outputCountPerPrompt') }}</label>
                <select :id="`${fieldId}-output-count`" v-model.number="outputCountDraft" class="input">
                  <option v-for="count in outputCountOptions" :key="count" :value="count">{{ t('batchImage.create.outputCountOption', { n: count }, count) }}</option>
                </select>
                <p class="input-hint">{{ t('batchImage.create.limitsHint', { maxPerItem: BATCH_IMAGE_MAX_OUTPUTS_PER_ITEM, maxPerJob: BATCH_IMAGE_MAX_OUTPUTS_PER_JOB, refLimit: selectedModelReferenceLimit }) }}</p>
              </div>
            </div>
            <ul v-if="referenceImageDrafts.length" class="ag-wide batch-refs">
              <li v-for="(ref, refIndex) in referenceImageDrafts" :key="`${ref.name}-${refIndex}`">
                <span :title="ref.name">{{ ref.name }}</span>
                <button type="button" :title="t('batchImage.create.removeReferenceImage')" :aria-label="t('batchImage.create.removeReferenceImage') + ' ' + ref.name" @click="removeReferenceImageDraft(refIndex)">
                  <Icon name="x" size="sm" />
                </button>
              </li>
            </ul>
            <template #foot>
              <label v-if="selectedModelReferenceLimit > 0 || referenceReader" class="batch-add-reference btn btn-secondary" :data-disabled="referenceDisabled || undefined">
                <Icon v-if="referenceReader" name="refresh" size="sm" class="animate-spin" />
                {{ referenceReader ? t('common.loading') : t('batchImage.create.referenceImage') }}
                <input type="file" accept="image/png,image/jpeg,image/webp" multiple class="sr-only" :disabled="referenceDisabled" @change="handleReferenceImageFiles" />
              </label>
              <button type="button" class="btn btn-secondary" :disabled="!promptDraft.trim() || !!referenceReader || submitting" @click="addPromptRow">{{ t('common.add') }}</button>
            </template>
          </SetSection>

          <ol v-if="promptRows.length" class="batch-prompts">
            <li v-for="(row, index) in promptRows" :key="row.localId">
              <div>
                <span class="batch-prompt-id">
                  <strong>{{ row.custom_id }}</strong>
                  <span v-if="row.output_count > 1">×{{ row.output_count }}</span>
                  <span v-if="row.reference_images.length">{{ t('batchImage.create.referenceCount', { n: row.reference_images.length }, row.reference_images.length) }}</span>
                </span>
                <p :title="row.prompt">{{ row.prompt }}</p>
              </div>
              <button type="button" :title="t('common.delete')" :aria-label="t('common.delete') + ' ' + row.custom_id" @click="removePromptRow(index)">
                <Icon name="trash" size="md" />
              </button>
            </li>
          </ol>

          <p class="batch-terms">{{ t('batchImage.create.cancelNotice') }}</p>
        </div>
      </form>

      <template #footer>
        <p v-if="submitting" role="status">{{ t('batchImage.create.submittingNotice') }}</p>
        <p v-else class="batch-output" aria-live="polite" aria-atomic="true">
          {{ t('batchImage.create.outputCountOption', { n: estimatedOutputCount }, estimatedOutputCount) }}
          · {{ t('batchImage.create.promptCount', { n: promptRows.length }, promptRows.length) }}
          · {{ t('batchImage.create.imageSize') }} 1K
        </p>
        <button type="button" class="btn btn-secondary" :disabled="submitting" @click="closeCreateModal">{{ t('common.cancel') }}</button>
        <button type="button" class="btn btn-primary" :disabled="submitting || !!referenceReader || loadingModels || (parsedItems.length === 0 && !promptDraft.trim()) || !selectedApiKey || !form.model" @click="submitJob">
          <Icon v-if="submitting" name="refresh" size="sm" class="mr-2 animate-spin" />
          {{ submitting ? t('common.submitting') : t('batchImage.actions.submitJob') }}
        </button>
      </template>
    </BaseDialog>

    <BaseDialog :show="showGuideModal" :title="t('batchImage.guide.title')" width="wide" @close="showGuideModal = false">
      <div class="ag-sections">
        <ol class="ag-rooms batch-steps" style="--ag-rooms: 2" data-stack>
          <li v-for="step in 4" :key="step" class="ag-room"><strong aria-hidden="true">{{ step }}</strong><span>{{ t(`batchImage.guide.step${step}`) }}</span></li>
        </ol>
        <SetSection :title="t('batchImage.guide.skillTitle')" bare>
          <template #right><button type="button" class="btn btn-secondary" :disabled="!agentInstruction" @click="copyInstruction">{{ t('batchImage.actions.copyInstruction') }}</button></template>
          <div v-if="guideFailed" role="alert" class="ag-room-state batch-failed">
            <span>{{ t('batchImage.guide.loadError') }}</span>
            <button type="button" class="btn btn-secondary" @click="guideRetry++">{{ t('common.tryAgain') }}</button>
          </div>
          <p v-else-if="!agentInstruction" role="status" class="ag-room-state">{{ t('common.loading') }}</p>
          <textarea v-else :aria-label="t('batchImage.guide.skillTitle')" :value="agentInstruction" readonly class="batch-guide" rows="14" />
        </SetSection>
      </div>
    </BaseDialog>
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </AppLayout>
</template>

<script setup lang="ts">
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import { formatCny } from '@/utils/currency'
import { createBatchPreviewCache } from '@/utils/batchPreviewCache'

import { useId, computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery } from '@vueuse/core'
import FloatingMenu from '@/components/common/FloatingMenu.vue'
import ReadingGrid from '@/components/common/ReadingGrid.vue'
import RecordToolbar from '@/components/layout/RecordToolbar.vue'
import SelectionBand from '@/components/admin/SelectionBand.vue'
import PhoneFilterDisclosure from '@/components/common/PhoneFilterDisclosure.vue'
import AppLayout from '@/components/layout/AppLayout.vue'
import TablePageLayout from '@/components/layout/TablePageLayout.vue'
import RowActions from '@/components/common/RowActions.vue'
import DataTable from '@/components/common/DataTable.vue'
import BaseDialog from '@/components/common/BaseDialog.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import Pagination from '@/components/common/Pagination.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import SetSection from '@/components/common/SetSection.vue'
import Select, { type SelectOption } from '@/components/common/Select.vue'
import SearchInput from '@/components/common/SearchInput.vue'
import Icon from '@/components/icons/Icon.vue'
import { useClipboard } from '@/composables/useClipboard'
import { getPersistedPageSize, setPersistedPageSize } from '@/composables/usePersistedPageSize'
import { useAppStore } from '@/stores/app'
import { formatDateTimeToMinute } from '@/utils/format'
import { keysAPI } from '@/api'
import {
  cancelBatchImageJob,
  deleteBatchImageJobRecord,
  downloadBatchImageZip,
  getBatchImageItemContent,
  getBatchImageJob,
  listBatchImageJobs,
  listBatchImageItems,
  listBatchImageModels,
  saveBlob,
  submitBatchImageJob,
  type BatchImageItem,
  type BatchImageJob,
  type BatchImageJobsListOptions,
  type BatchImageReferenceImage,
  type BatchImageStatus,
  type BatchImageSubmitItem,
  type BatchImageSubmitRequest,
} from '@/api/batchImage'
import type { ApiKey } from '@/types'
import type { Column } from '@/components/common/types'
import { useCompactCards } from '@/composables/useCompactCards'

const fieldId = useId()

type BatchImageJobRow = Pick<BatchImageJob, 'id' | 'task_name' | 'parent_batch_id' | 'status' | 'model' | 'provider' | 'item_count' | 'success_count' | 'fail_count' | 'estimated_cost' | 'hold_amount' | 'actual_cost' | 'created_at' | 'downloaded_at'> & {
  api_key_id: number
  api_key_name: string
  child_count: number
  is_child?: boolean
}

type BatchImageDetailItem = BatchImageItem & {
  batch_id: string
  source_task_name: string
}

type PromptRow = {
  localId: string
  custom_id: string
  prompt: string
  output_count: number
  reference_images: BatchImageReferenceImage[]
}

type ReferenceImageDraft = BatchImageReferenceImage & {
  name: string
  size: number
}

type PreviewImageSource = ImageBitmap | HTMLImageElement

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'cancelled', 'output_deleted'])
const PREVIEW_THUMBNAIL_MAX_EDGE = 360
const PREVIEW_THUMBNAIL_QUALITY = 0.72
const BATCH_IMAGE_MAX_OUTPUTS_PER_ITEM = 4
const BATCH_IMAGE_MAX_OUTPUTS_PER_JOB = 200
const outputCountOptions = Array.from({ length: BATCH_IMAGE_MAX_OUTPUTS_PER_ITEM }, (_, index) => index + 1)

const appStore = useAppStore()
const { copyToClipboard } = useClipboard()
const { t, locale } = useI18n()
const { pendingAction, confirmAction } = useActionDialog()

const batchPage = ref<InstanceType<typeof TablePageLayout> | null>(null)
const desktop = useMediaQuery('(min-width: 1024px)')
/** The table needs its columns to keep one line each; narrower than this, a job is a card. */
const compactCards = useCompactCards(batchPage, 1040)
const stacked = computed(() => !desktop.value || compactCards.value)
const columns = computed<Column[]>(() => [
  { key: 'id', label: t('batchImage.columns.taskName'), mobileRole: 'title' },
  // In the table the key stands under the model it was used for; on a card it has a cell of its own.
  { key: 'model', label: stacked.value ? t('batchImage.columns.model') : `${t('batchImage.columns.model')} · ${t('batchImage.columns.apiKey')}`, mobileRole: 'lead' },
  ...(stacked.value ? [{ key: 'api_key_name', label: t('batchImage.columns.apiKey'), mobileRole: 'pair' } satisfies Column] : []),
  { key: 'status', label: t('common.status'), mobileRole: 'corner' },
  { key: 'counts', label: t('batchImage.columns.result'), mobileRole: 'pair', numeric: true },
  { key: 'cost', label: t('batchImage.columns.cost'), mobileRole: 'pair', numeric: true },
  { key: 'downloaded', label: t('batchImage.columns.downloadStatus'), mobileRole: 'pair' },
  { key: 'actions', label: t('common.actions') },
])

const statusFilterOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('batchImage.filters.allStatuses') },
  { value: 'queued', label: t('batchImage.status.queued') },
  { value: 'running', label: t('batchImage.status.running') },
  { value: 'processing_results', label: t('batchImage.status.processingResults') },
  { value: 'settling', label: t('batchImage.status.settling') },
  { value: 'completed', label: t('batchImage.status.completed') },
  { value: 'failed', label: t('batchImage.status.failed') },
  { value: 'cancelled', label: t('batchImage.status.cancelled') },
  { value: 'output_deleted', label: t('batchImage.status.outputDeleted') },
])

const downloadFilterOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('batchImage.filters.allDownloadStates') },
  { value: 'true', label: t('batchImage.filters.downloaded') },
  { value: 'false', label: t('batchImage.filters.notDownloaded') },
])

const form = reactive({
  apiKeyId: 0,
  taskName: '',
  model: '',
  responseMimeType: 'image/png',
})

const filters = reactive({
  taskName: '',
  apiKeyId: '',
  status: '',
  downloaded: '',
})

const activeBatchFilters = computed(() => [filters.apiKeyId, filters.status, filters.downloaded].filter(Boolean).length)
const pagination = reactive({
  page: 1,
  page_size: Math.min(getPersistedPageSize(20), 100),
  has_more: false,
})

const apiKeys = ref<ApiKey[]>([])
const loadingKeys = ref(false)
const loadingJobs = ref(false)
/** A list that could not be read is not an empty list, and must not say so; nor may one whose keys could not be read. */
const loadFailed = ref(false)
let keysFailed = false
const submitting = ref(false)
const refreshing = ref(false)
const cancelling = ref(false)
const downloading = ref(false)
const downloadingBatchId = ref('')
const retryingBatchId = ref('')
const bulkDownloading = ref(false)
const bulkDeleting = ref(false)
const deletingBatchId = ref('')
const loadingItems = ref(false)
const loadingModels = ref(false)
const showCreateModal = ref(false)
const showGuideModal = ref(false)
const currentJob = ref<BatchImageJob | null>(null)
const selectedBatchId = ref('')
const selectedBatchApiKeyId = ref(0)
const items = ref<BatchImageDetailItem[]>([])
const batchJobs = ref<BatchImageJobRow[]>([])
const selectedJobIds = ref(new Set<string>())
const expandedParentIds = ref(new Set<string>())
const promptRows = ref<PromptRow[]>([])
const promptDraft = ref('')
const customIdDraft = ref('')
const outputCountDraft = ref(1)
const referenceImageDrafts = ref<ReferenceImageDraft[]>([])
const itemPreviewUrls = reactive<Record<string, string>>({})
const previewLoadingIds = ref(new Set<string>())
const previewErrorIds = ref(new Set<string>())
const previewImageItem = ref<BatchImageItem | null>(null)
const availableBatchImageModels = ref<Array<{ value: string; label: string }>>([])
const modelLoadError = ref('')
const openMoreJobId = ref('')
const moreAnchor = ref<HTMLElement | null>(null)
const promptAnchor = ref<HTMLElement | null>(null)
const copyPromptButton = ref<HTMLButtonElement | null>(null)
const promptPopover = reactive({
  visible: false,
  text: '',
  key: '',
})
// Limit active downloads when a user has many keys or retry batches.
const concurrentReads = 6
let keyRequest: AbortController | null = null
let listRequest: AbortController | null = null
const referenceReader = shallowRef<FileReader | null>(null)
let pollTimer: ReturnType<typeof setInterval> | null = null
let disposed = false
let detailRequest: AbortController | null = null
let previewRequest: AbortController | null = null
const previewCache = createBatchPreviewCache()
let previewCacheCleanupTimer: ReturnType<typeof setInterval> | null = null
let promptPopoverCloseTimer: ReturnType<typeof setTimeout> | null = null
let promptPopoverOpenTimer: ReturnType<typeof setTimeout> | null = null
let activePromptPopoverTarget: HTMLElement | null = null

const geminiApiKeys = computed(() =>
  apiKeys.value.filter((key) =>
    key.status === 'active' &&
    key.group?.platform === 'gemini' &&
    key.group?.allow_batch_image_generation === true,
  ),
)

const selectedApiKey = computed(() =>
  geminiApiKeys.value.find((key) => key.id === Number(form.apiKeyId)) || null,
)

const filteredApiKeys = computed(() => {
  const selectedFilterID = Number(filters.apiKeyId || 0)
  if (!selectedFilterID) return geminiApiKeys.value
  return geminiApiKeys.value.filter(key => key.id === selectedFilterID)
})

const createKeyOptions = computed(() => geminiApiKeys.value.map(key => ({
  value: key.id,
  label: [key.name || '#' + key.id, key.group?.name || 'Gemini'].join(' · '),
})))

const apiKeyFilterOptions = computed<SelectOption[]>(() => [
  { value: '', label: t('batchImage.filters.allApiKeys') },
  ...geminiApiKeys.value.map(key => ({
    value: String(key.id),
    label: key.name || `API Key #${key.id}`,
  })),
])

const selectedRows = computed(() =>
  batchJobs.value.filter(job => selectedJobIds.value.has(job.id)),
)

const childrenByParent = computed(() => {
  const groups = new Map<string, BatchImageJobRow[]>()
  for (const job of batchJobs.value) {
    if (!job.parent_batch_id) continue
    const rows = groups.get(job.parent_batch_id) || []
    rows.push(job)
    groups.set(job.parent_batch_id, rows)
  }
  for (const rows of groups.values()) {
    rows.sort((a, b) => a.created_at - b.created_at)
  }
  return groups
})

/** The rows of the first rank: main jobs, and a retry whose main job stands on another page, which would be on none. */
const rootJobs = computed(() => {
  const ids = new Set(batchJobs.value.map(job => job.id))
  return batchJobs.value.filter(job => !job.parent_batch_id || !ids.has(job.parent_batch_id))
})

const visibleBatchJobs = computed(() => {
  const rows: BatchImageJobRow[] = []
  for (const job of rootJobs.value) {
    rows.push(job.parent_batch_id ? { ...job, is_child: true } : job)
    if (expandedParentIds.value.has(job.id)) {
      rows.push(...(childrenByParent.value.get(job.id) || []).map(child => ({ ...child, is_child: true })))
    }
  }
  return rows
})

/** Where the list of each key stands when a page opens, by key id. The newest jobs of all keys share one page, so the
    keys do not advance by whole pages: a job that did not fit on this page has to open the next one. */
let pageStarts: Array<Record<number, number>> = [{}]
/** Jobs up to the end of this page, and one more while others follow. */
const knownTotal = computed(() => pagination.has_more
  ? pagination.page * pagination.page_size + 1
  : (pagination.page - 1) * pagination.page_size + rootJobs.value.length)

const selectedDownloadableRows = computed(() =>
  selectedRows.value.filter(job => canDownload(job)),
)

const previewImageUrl = computed(() => {
  const item = previewImageItem.value
  if (!item) return ''
  return itemPreviewUrls[itemPreviewKey(item)] || ''
})

const recoveredOriginalCustomIds = computed(() => recoveredCustomIds(items.value, detailRootBatchId()))

const currentDisplayJob = computed(() => {
  if (!currentJob.value) return null
  return displayJob(currentJob.value)
})

/** The dialog has a floor only while something can be done with the job. */
const hasDetailActions = computed(() => {
  const job = currentJob.value
  return !!job && (canCancel(job) || canDownload(job) || canRetry(job))
})
/** Most jobs have nothing to explain; then the items have no column for it. */
const hasReasons = computed(() => items.value.some(item => itemReason(item)))

/** The state among the readings says in ink what its badge says in the list. */
const stateInk: Partial<Record<ReturnType<typeof statusBadgeClass>, string>> = { 'badge-danger': 'batch-crit', 'badge-warning': 'batch-warn' }
const detailReadings = computed(() => {
  const job = currentDisplayJob.value
  if (!job) return []
  return [
    { label: t('common.status'), value: statusLabel(job), valueClass: stateInk[statusBadgeClass(job)] },
    {
      label: t(hasChildJobs(job.id) ? 'batchImage.detail.aggregatedResult' : 'batchImage.detail.result'),
      value: t('batchImage.list.succeeded', { n: job.success_count }),
      meta: job.fail_count > 0 ? t('batchImage.list.failed', { n: job.fail_count }) : undefined
    },
    { label: t('batchImage.detail.cost'), value: costLabel(job) },
    {
      label: t('batchImage.detail.downloadStatus'),
      value: currentJob.value?.downloaded_at ? formatDate(currentJob.value.downloaded_at) : t('batchImage.list.notDownloaded')
    }
  ]
})

const endpointBase = computed(() => {
  const configured = appStore.apiBaseUrl?.trim()
  if (configured) return configured.replace(/\/+$/, '')
  if (typeof window !== 'undefined') return window.location.origin.replace(/\/+$/, '')
  return '<你的 AG_> API 端点>'
})

const selectedModelReferenceLimit = computed(() => referenceImageLimitForModel(form.model))
const referenceDisabled = computed(() => Boolean(referenceReader.value) || loadingModels.value || submitting.value
  || referenceImageDrafts.value.length >= selectedModelReferenceLimit.value)

const estimatedOutputCount = computed(() =>
  promptRows.value.reduce((sum, row) => sum + normalizeOutputCount(row.output_count), 0),
)

const parsedItems = computed<BatchImageSubmitItem[]>(() => {
  const used = new Set<string>()
  return promptRows.value
    .map((row, index) => {
      const customID = uniqueCustomID(row.custom_id || `img_${String(index + 1).padStart(3, '0')}`, used, index)
      const item: BatchImageSubmitItem = { custom_id: customID, prompt: row.prompt.trim() }
      const outputCount = normalizeOutputCount(row.output_count)
      if (outputCount > 1) {
        item.output_count = outputCount
      }
      if (row.reference_images.length) {
        item.reference_images = row.reference_images
      }
      return item
    })
    .filter(item => item.prompt)
})

function referenceImageLimitForModel(model: string) {
  const normalized = String(model || '').toLowerCase()
  if (normalized.includes('pro-image')) return 14
  if (normalized.includes('flash-image')) return 3
  return 0
}

const guideTemplate = ref('')
const guideFailed = ref(false)
const guideRetry = ref(0)
const agentInstruction = computed(() => {
  const endpoint = endpointBase.value
  const batchUrl = endpoint.replace(/\/+$/, '') + '/v1/images/batches'
  return guideTemplate.value.replace(/\{\{(endpoint|batchUrl)\}\}/g, (_, key) => key === 'endpoint' ? endpoint : batchUrl)
})

watch([showGuideModal, () => locale.value, guideRetry], async ([open], _previous, onCleanup) => {
  guideTemplate.value = ''
  guideFailed.value = false
  if (!open) return
  let current = true
  onCleanup(() => { current = false })
  try {
    const guide = isZhLocale()
      ? await import('@/i18n/locales/zh/batch-image.md?raw')
      : await import('@/i18n/locales/en/batch-image.md?raw')
    // What is copied is what is shown: a textarea has no carriage returns.
    if (current) guideTemplate.value = guide.default.replace(/\r\n/g, '\n').trim()
  } catch {
    if (current) guideFailed.value = true
  }
})

function uniqueCustomID(raw: string, used: Set<string>, index: number): string {
  const base = raw.replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || `img_${String(index + 1).padStart(3, '0')}`
  let candidate = base
  let suffix = 2
  while (used.has(candidate)) {
    candidate = `${base}_${suffix}`
    suffix += 1
  }
  used.add(candidate)
  return candidate
}

function normalizeOutputCount(value: unknown): number {
  const parsed = Math.floor(Number(value || 1))
  if (!Number.isFinite(parsed)) return 1
  return Math.min(BATCH_IMAGE_MAX_OUTPUTS_PER_ITEM, Math.max(1, parsed))
}

function addPromptRow() {
  const prompt = promptDraft.value.trim()
  if (!prompt) return
  const outputCount = normalizeOutputCount(outputCountDraft.value)
  const used = new Set(promptRows.value.map(row => row.custom_id))
  const customID = uniqueCustomID(customIdDraft.value || `img_${String(promptRows.value.length + 1).padStart(3, '0')}`, used, promptRows.value.length)
  promptRows.value = [
    ...promptRows.value,
    {
      localId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      custom_id: customID,
      prompt,
      output_count: outputCount,
      reference_images: referenceImageDrafts.value.map(({ name: _name, size: _size, ...ref }) => ref),
    },
  ]
  promptDraft.value = ''
  customIdDraft.value = ''
  outputCountDraft.value = 1
  referenceImageDrafts.value = []
}

function removePromptRow(index: number) {
  promptRows.value = promptRows.value.filter((_, currentIndex) => currentIndex !== index)
}

function removeReferenceImageDraft(index: number) {
  referenceImageDrafts.value = referenceImageDrafts.value.filter((_, currentIndex) => currentIndex !== index)
}

async function handleReferenceImageFiles(event: Event) {
  const input = event.target as HTMLInputElement
  const files = Array.from(input.files || [])
  input.value = ''
  if (files.length === 0 || referenceReader.value || disposed) return
  const limit = selectedModelReferenceLimit.value
  if (limit <= 0) {
    appStore.showError(t('batchImage.create.modelNoReferenceImages'))
    return
  }
  const slots = Math.max(0, limit - referenceImageDrafts.value.length)
  if (slots <= 0) {
    appStore.showError(t('batchImage.create.refLimitReached', { limit }))
    return
  }
  const accepted = files.slice(0, slots)
  if (accepted.length < files.length) {
    appStore.showError(t('batchImage.create.refLimitExceededIgnored', { limit }))
  }
  const reader = new FileReader()
  referenceReader.value = reader
  try {
    const next: ReferenceImageDraft[] = []
    for (const file of accepted) {
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
        appStore.showError(t('batchImage.create.refFormatUnsupported'))
        continue
      }
      if (file.size > 10 * 1024 * 1024) {
        appStore.showError(t('batchImage.create.refFileTooLarge', { name: file.name }))
        continue
      }
      let data: string
      try {
        data = await readFileAsBase64(reader, file)
      } catch {
        if (reader !== referenceReader.value) return
        appStore.showError(t('batchImage.create.readFailed', { name: file.name }))
        continue
      }
      if (reader !== referenceReader.value) return
      next.push({
        id: file.name,
        type: 'reference',
        mime_type: file.type,
        data,
        name: file.name,
        size: file.size,
      })
    }
    referenceImageDrafts.value = [...referenceImageDrafts.value, ...next]
  } finally {
    if (referenceReader.value === reader) referenceReader.value = null
  }
}

function stopReferenceRead() {
  const reader = referenceReader.value
  referenceReader.value = null
  reader?.abort()
}

function readFileAsBase64(reader: FileReader, file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    reader.onabort = () => reject(new DOMException('Draft closed', 'AbortError'))
    reader.onerror = () => reject(reader.error || new Error('Failed to read file'))
    reader.onload = () => {
      const result = String(reader.result || '')
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result)
    }
    reader.readAsDataURL(file)
  })
}

async function loadApiKeys() {
  if (disposed) return false
  keyRequest?.abort()
  const controller = new AbortController()
  keyRequest = controller
  const { signal } = controller
  loadingKeys.value = true
  try {
    const response = await keysAPI.list(1, 100, { status: 'active', sort_by: 'created_at', sort_order: 'desc' }, { signal })
    if (signal.aborted) return false
    keysFailed = false
    apiKeys.value = response.items || []
    if (!selectedApiKey.value && geminiApiKeys.value.length > 0) {
      form.apiKeyId = geminiApiKeys.value[0].id
    }
    if (filters.apiKeyId && !geminiApiKeys.value.some(key => String(key.id) === filters.apiKeyId)) {
      filters.apiKeyId = ''
    }
    if (!selectedApiKey.value) {
      availableBatchImageModels.value = []
      form.model = ''
    }
  } catch (error: any) {
    if (signal.aborted) return false
    keysFailed = true
    appStore.showError(batchImageErrorMessage(error, batchImageText('loadKeysFailed')))
  } finally {
    if (keyRequest === controller) {
      loadingKeys.value = false
      keyRequest = null
    }
  }
  return true
}

async function loadAvailableModels(key: ApiKey, signal: AbortSignal) {
  loadingModels.value = true
  try {
    const result = await listBatchImageModels(key.key, signal)
    if (signal.aborted) return
    const seen = new Set<string>()
    availableBatchImageModels.value = (result.data || [])
      .map(model => String(model.id || '').trim())
      .filter((model) => {
        if (!model || seen.has(model)) return false
        seen.add(model)
        return true
      })
      .map(model => ({ value: model, label: model }))
    if (!seen.has(form.model)) form.model = availableBatchImageModels.value[0]?.value || ''
  } catch (error: any) {
    if (signal.aborted) return
    form.model = ''
    modelLoadError.value = batchImageErrorMessage(error, batchImageText('loadModelsFailed'))
  } finally {
    if (!signal.aborted) loadingModels.value = false
  }
}

async function refreshPage() {
  if (await loadApiKeys()) await loadBatchJobs()
}

function applyFilters() {
  pagination.page = 1
  selectedJobIds.value = new Set()
  void loadBatchJobs()
}

function resetFilters() {
  filters.taskName = ''
  filters.apiKeyId = ''
  filters.status = ''
  filters.downloaded = ''
  applyFilters()
}

function listOptions(): BatchImageJobsListOptions {
  const options: BatchImageJobsListOptions = {
    limit: pagination.page_size,
  }
  if (filters.taskName.trim()) options.taskName = filters.taskName.trim()
  if (filters.status) options.status = filters.status
  if (filters.downloaded) options.downloaded = filters.downloaded
  return options
}

function toJobRow(job: BatchImageJob, key = selectedApiKey.value): BatchImageJobRow {
  return {
    id: job.id,
    task_name: job.task_name || defaultTaskName(job.created_at),
    parent_batch_id: job.parent_batch_id || null,
    status: job.status,
    model: job.model,
    provider: job.provider,
    item_count: job.item_count,
    success_count: job.success_count,
    fail_count: job.fail_count,
    estimated_cost: job.estimated_cost,
    hold_amount: job.hold_amount,
    actual_cost: job.actual_cost,
    created_at: job.created_at,
    downloaded_at: job.downloaded_at,
    api_key_id: key?.id || 0,
    api_key_name: key?.name || '',
    child_count: 0,
  }
}

function applyChildCounts(rows: BatchImageJobRow[]) {
  const counts = new Map<string, number>()
  for (const row of rows) {
    if (!row.parent_batch_id) continue
    counts.set(row.parent_batch_id, (counts.get(row.parent_batch_id) || 0) + 1)
  }
  return rows.map(row => ({ ...row, child_count: counts.get(row.id) || 0 }))
}

function displayJob<T extends Pick<BatchImageJob, 'id' | 'parent_batch_id' | 'status' | 'item_count' | 'success_count' | 'fail_count' | 'estimated_cost' | 'hold_amount' | 'actual_cost'>>(job: T): T {
  if (job.parent_batch_id) return job
  const children = childrenByParent.value.get(job.id) || []
  if (!children.length) return job

  const childSuccess = children.reduce((sum, child) => sum + child.success_count, 0)
  const childEstimated = children.reduce((sum, child) => sum + child.estimated_cost, 0)
  const childHold = children.reduce((sum, child) => sum + child.hold_amount, 0)
  const childActual = children.reduce((sum, child) => sum + (child.actual_cost || 0), 0)
  const childActualReady = children.every(child => child.actual_cost !== null)
  const successCount = Math.min(job.item_count, job.success_count + childSuccess)
  const failCount = Math.max(0, job.item_count - successCount)
  const actualCost = job.actual_cost === null
    ? (childActualReady ? childActual : null)
    : job.actual_cost + childActual

  return {
    ...job,
    success_count: successCount,
    fail_count: failCount,
    status: failCount === 0 && TERMINAL_STATUSES.has(job.status) ? 'completed' : job.status,
    estimated_cost: job.estimated_cost + childEstimated,
    hold_amount: job.hold_amount + childHold,
    actual_cost: actualCost,
  }
}

function hasChildJobs(batchId: string) {
  return (childrenByParent.value.get(batchId) || []).length > 0
}

function toggleChildRows(batchId: string) {
  const next = new Set(expandedParentIds.value)
  if (next.has(batchId)) next.delete(batchId)
  else next.add(batchId)
  expandedParentIds.value = next
}

function closeMoreMenu() {
  openMoreJobId.value = ''
  moreAnchor.value = null
}

function toggleMoreMenu(job: BatchImageJobRow, event: MouseEvent) {
  if (openMoreJobId.value === job.id) {
    closeMoreMenu()
    return
  }
  const trigger = event.currentTarget as HTMLElement | null
  if (!trigger) return
  moreAnchor.value = trigger
  openMoreJobId.value = job.id
}

function cancelPromptPopoverClose() {
  if (!promptPopoverCloseTimer) return
  clearTimeout(promptPopoverCloseTimer)
  promptPopoverCloseTimer = null
}

function cancelPromptPopoverOpen() {
  if (!promptPopoverOpenTimer) return
  clearTimeout(promptPopoverOpenTimer)
  promptPopoverOpenTimer = null
}

function closePromptPopover() {
  cancelPromptPopoverOpen()
  cancelPromptPopoverClose()
  promptPopover.visible = false
  promptPopover.text = ''
  promptPopover.key = ''
  promptAnchor.value = null
  activePromptPopoverTarget = null
}

function schedulePromptPopoverClose() {
  cancelPromptPopoverOpen()
  cancelPromptPopoverClose()
  promptPopoverCloseTimer = setTimeout(() => {
    closePromptPopover()
  }, 180)
}

function schedulePromptPopoverOpen(event: MouseEvent | PointerEvent, text: string) {
  const target = event.currentTarget as HTMLElement | null
  if (!target) return
  const value = String(text || '').trim()
  if (!value || value === '-') return
  activePromptPopoverTarget = target
  cancelPromptPopoverOpen()
  cancelPromptPopoverClose()
  promptPopoverOpenTimer = setTimeout(() => {
    if (activePromptPopoverTarget !== target || !document.body.contains(target)) return
    openPromptPopover(target, value)
  }, 520)
}

function activatePrompt(event: MouseEvent, text: string) {
  showPromptPopover(event, text)
  if (event.detail === 0) nextTick(() => copyPromptButton.value?.focus({ preventScroll: true }))
}

function showPromptPopover(event: MouseEvent | FocusEvent, text: string) {
  if (event.type === 'focus' && event.relatedTarget === copyPromptButton.value && copyPromptButton.value) return
  const value = String(text || '').trim()
  if (!value || value === '-') return
  const target = event.currentTarget as HTMLElement | null
  cancelPromptPopoverClose()
  cancelPromptPopoverOpen()
  if (!target) return
  activePromptPopoverTarget = target
  openPromptPopover(target, value)
}

function openPromptPopover(target: HTMLElement, value: string) {
  promptPopover.text = value
  promptPopover.key = target.dataset.promptKey ?? ''
  promptAnchor.value = target
  promptPopover.visible = true
}

function copyPromptPopover() {
  if (!promptPopover.text) return
  void copyToClipboard(promptPopover.text, t('batchImage.promptPopover.copied'))
}

async function loadBatchJobs() {
  if (disposed) return
  listRequest?.abort()
  listRequest = null
  const keys = filteredApiKeys.value
  closeMoreMenu()
  if (!keys.length) {
    loadingJobs.value = false
    loadFailed.value = keysFailed
    batchJobs.value = []
    pagination.has_more = false
    return
  }
  const controller = new AbortController()
  listRequest = controller
  const { signal } = controller
  loadingJobs.value = true
  loadFailed.value = false
  try {
    const options = listOptions()
    const starts = pageStarts[pagination.page - 1] ?? {}
    const startOf = (key: ApiKey) => starts[key.id] ?? (pagination.page - 1) * pagination.page_size
    const rows: BatchImageJobRow[] = []
    let hasMore = false
    // Keep only the newest page. Merge in key order to keep ties stable.
    for (let start = 0; start < keys.length; start += concurrentReads) {
      const group = keys.slice(start, start + concurrentReads)
      const results = await Promise.all(group.map(key => listBatchImageJobs(key.key, { ...options, cursor: String(startOf(key)) }, signal)))
      if (signal.aborted) return
      for (const [i, result] of results.entries()) {
        hasMore ||= Boolean(result.has_more)
        for (const job of result.data || []) rows.push(toJobRow(job, group[i]))
      }
      rows.sort((a, b) => b.created_at - a.created_at)
      if (rows.length > pagination.page_size) { rows.length = pagination.page_size; hasMore = true }
    }
    batchJobs.value = applyChildCounts(rows)
    pagination.has_more = hasMore
    // Each key goes on after the last of its jobs that found a place here.
    const shown = new Map<number, number>()
    for (const row of rows) shown.set(row.api_key_id, (shown.get(row.api_key_id) ?? 0) + 1)
    pageStarts = [...pageStarts.slice(0, pagination.page), Object.fromEntries(keys.map(key => [key.id, startOf(key) + (shown.get(key.id) ?? 0)]))]
    const visibleIds = new Set(visibleBatchJobs.value.map(row => row.id))
    selectedJobIds.value = new Set([...selectedJobIds.value].filter(id => visibleIds.has(id)))
  } catch (error: any) {
    if (signal.aborted) return
    controller.abort()
    loadFailed.value = true
    appStore.showError(batchImageErrorMessage(error, batchImageText('loadJobsFailed')))
  } finally {
    if (listRequest === controller) {
      listRequest = null
      loadingJobs.value = false
    }
  }
}

function upsertJob(job: BatchImageJob) {
  const next = toJobRow(job)
  const index = batchJobs.value.findIndex(item => item.id === job.id)
  if (index >= 0) {
    const rows = [...batchJobs.value]
    rows[index] = { ...next, is_child: rows[index].is_child }
    batchJobs.value = applyChildCounts(rows)
    return
  }
  batchJobs.value = applyChildCounts([next, ...batchJobs.value].slice(0, pagination.page_size))
}

function handlePageChange(page: number) {
  if (page < 1 || page === pagination.page) return
  pagination.page = page
  selectedJobIds.value = new Set()
  void loadBatchJobs()
}

function handlePageSizeChange(value: string | number | boolean | null) {
  if (value === null || typeof value === 'boolean') return
  const nextSize = Math.min(Math.max(Number(value) || 20, 1), 100)
  pagination.page_size = nextSize
  pagination.page = 1
  setPersistedPageSize(nextSize)
  selectedJobIds.value = new Set()
  void loadBatchJobs()
}

function openCreateModal() {
  showCreateModal.value = true
  if (!apiKeys.value.length && !loadingKeys.value) {
    void loadApiKeys()
  }
}

function closeCreateModal() {
  if (submitting.value) return
  showCreateModal.value = false
  resetCreateDraft()
}

function resetCreateDraft() {
  stopReferenceRead()
  form.taskName = ''
  form.responseMimeType = 'image/png'
  promptRows.value = []
  promptDraft.value = ''
  customIdDraft.value = ''
  outputCountDraft.value = 1
  referenceImageDrafts.value = []
}

function closeDetail() {
  stopPolling()
  detailRequest?.abort()
  detailRequest = null
  refreshing.value = false
  currentJob.value = null
  selectedBatchId.value = ''
  selectedBatchApiKeyId.value = 0
  items.value = []
  clearItemPreviews()
}

function keyForSelectedBatch(): ApiKey | null {
  if (selectedBatchApiKeyId.value) {
    const key = geminiApiKeys.value.find(item => item.id === selectedBatchApiKeyId.value)
    if (key) return key
  }
  return selectedApiKey.value
}

function requireApiKey(): ApiKey | null {
  if (!selectedApiKey.value) {
    appStore.showError(batchImageText('selectApiKey'))
    return null
  }
  return selectedApiKey.value
}

function validateForm(): boolean {
  if (!requireApiKey()) return false
  if (!form.model) {
    appStore.showError(availableBatchImageModels.value.length === 0 ? batchImageText('noModelsForKey') : batchImageText('selectModel'))
    return false
  }
  if (parsedItems.value.length === 0) {
    appStore.showError(batchImageText('promptRequired'))
    return false
  }
  if (estimatedOutputCount.value > BATCH_IMAGE_MAX_OUTPUTS_PER_JOB) {
    appStore.showError(batchImageText('tooManyOutputImages'))
    return false
  }
  const refLimit = selectedModelReferenceLimit.value
  if (promptRows.value.some(row => row.reference_images.length > refLimit)) {
    appStore.showError(batchImageText('tooManyReferenceImages'))
    return false
  }
  return true
}

async function submitJob() {
  if (submitting.value || referenceReader.value || loadingModels.value) return
  if (promptDraft.value.trim()) addPromptRow()
  if (!validateForm()) return
  const key = requireApiKey()
  if (!key) return
	  submitting.value = true
	  try {
	    const job = await submitOnce(
	      key,
	      {
	        model: form.model,
        task_name: form.taskName.trim() || defaultTaskName(),
        image_size: '1K',
        response_mime_type: form.responseMimeType,
        items: parsedItems.value,
	      },
	      `sub2api-ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
	      [form.model, form.taskName.trim(), form.responseMimeType, parsedItems.value],
	    )
	    if (disposed) return
	    closeDetail()
	    currentJob.value = job
	    selectedBatchId.value = job.id
	    selectedBatchApiKeyId.value = key.id
	    items.value = []
	    upsertJob(job)
	    showCreateModal.value = false
	    resetCreateDraft()
	    appStore.showSuccess(batchImageText('submitted'))
	    void loadItems()
	    startPolling()
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('submitFailed')))
  } finally {
    submitting.value = false
  }
}

async function refreshSelected() {
  const id = selectedBatchId.value
  if (disposed || !id) return
  const key = keyForSelectedBatch() || requireApiKey()
  if (!key) return
  detailRequest?.abort()
  detailRequest = new AbortController()
  const { signal } = detailRequest
  refreshing.value = true
  try {
    const job = await getBatchImageJob(key.key, id, signal)
    if (signal.aborted || selectedBatchId.value !== id) return
    currentJob.value = job
    upsertJob(job)
    if (TERMINAL_STATUSES.has(job.status)) stopPolling()
  } catch (error: any) {
    if (!signal.aborted) appStore.showError(batchImageErrorMessage(error, batchImageText('refreshFailed')))
  } finally {
    if (detailRequest?.signal === signal) {
      detailRequest = null
      refreshing.value = false
    }
  }
}

async function refreshDetail() {
  await Promise.all([
    refreshSelected(),
    loadItems(),
  ])
}

function selectJob(batchId: string) {
  closeDetail()
  const row = batchJobs.value.find(job => job.id === batchId)
  if (row?.api_key_id && geminiApiKeys.value.some(key => key.id === row.api_key_id)) {
    form.apiKeyId = row.api_key_id
    selectedBatchApiKeyId.value = row.api_key_id
  } else {
    selectedBatchApiKeyId.value = 0
  }
  selectedBatchId.value = batchId
  currentJob.value = null
  items.value = []
  void refreshSelected()
  void loadItems()
}

function startPolling() {
  stopPolling()
  if (disposed || !currentJob.value || TERMINAL_STATUSES.has(currentJob.value.status)) return
  pollTimer = setInterval(() => {
    if (!currentJob.value || TERMINAL_STATUSES.has(currentJob.value.status)) {
      stopPolling()
      return
    }
    if (!refreshing.value) void refreshSelected()
  }, 8000)
}

function stopPolling() {
  if (pollTimer) {
    clearInterval(pollTimer)
    pollTimer = null
  }
}

function canCancel(job: Pick<BatchImageJob, 'status'>) {
  return !TERMINAL_STATUSES.has(job.status)
}

function canDownload(job: Pick<BatchImageJob, 'status' | 'success_count'>) {
  return job.status === 'completed' && job.success_count > 0
}

/** Takes a job as the service reports it: the images its retries have made up for are taken off here, and only here.
    A job and its retries are one family. While a retry is under way it still asks for these images, and what one retry could
    not make another may have made since: asking again, from any of them, would have an image made, and charged, twice. */
function canRetry(job: Pick<BatchImageJob, 'status' | 'fail_count'>) {
  const display = 'id' in job ? displayJob(job as BatchImageJob) : job
  if (!TERMINAL_STATUSES.has(display.status) || display.fail_count <= 0) return false
  if (!('id' in job)) return true
  const root = rootBatchIdForRetry(job as BatchImageJob)
  if (childrenByParent.value.get(root)?.some(child => !TERMINAL_STATUSES.has(child.status))) return false
  const main = batchJobs.value.find(row => row.id === root)
  return !main || displayJob(main).fail_count > 0
}

function isDownloadingJob(batchId: string) {
  return downloading.value && downloadingBatchId.value === batchId
}

function applyJobApiKey(job: BatchImageJobRow | Pick<BatchImageJob, 'id'>) {
  if ('api_key_id' in job && job.api_key_id && geminiApiKeys.value.some(key => key.id === job.api_key_id)) {
    form.apiKeyId = job.api_key_id
  }
}

function apiKeyForJob(job: BatchImageJobRow | Pick<BatchImageJob, 'id'>): ApiKey | null {
  if ('api_key_id' in job && job.api_key_id) {
    return geminiApiKeys.value.find(key => key.id === job.api_key_id) || null
  }
  return selectedApiKey.value
}

function toggleJobSelection(batchId: string, checked: boolean) {
  const next = new Set(selectedJobIds.value)
  if (checked) next.add(batchId)
  else next.delete(batchId)
  selectedJobIds.value = next
}

function chooseJobs(ids: Array<string | number>) {
  selectedJobIds.value = new Set(ids.map(String))
}

function canDeleteRecord(job: Pick<BatchImageJob, 'status'>) {
  return TERMINAL_STATUSES.has(job.status)
}

async function cancelSelected() {
  if (!currentJob.value) return
  const key = keyForSelectedBatch() || requireApiKey()
  if (!key) return
  const jobId = currentJob.value.id
  if (!await confirmAction({
    title: t('batchImage.actions.cancelJob'),
    message: batchImageText('cancelConfirm'),
    subject: jobName(currentJob.value),
    confirmText: t('batchImage.actions.cancelJob'),
    cancelText: t('batchImage.actions.keepJob'),
    danger: true
  })) return
  if (currentJob.value?.id !== jobId || !canCancel(currentJob.value)) return
  cancelling.value = true
  try {
    const job = await cancelBatchImageJob(key.key, jobId)
    if (disposed) return
    if (selectedBatchId.value === jobId) {
      detailRequest?.abort()
      currentJob.value = job
      if (TERMINAL_STATUSES.has(job.status)) stopPolling()
    }
    upsertJob(job)
    appStore.showSuccess(batchImageText('cancelled'))
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('cancelFailed')))
  } finally {
    cancelling.value = false
  }
}

async function downloadSelected() {
  if (!currentJob.value) return
  await downloadJob(currentJob.value)
}

async function retrySelected() {
  if (!currentJob.value) return
  await retryFailedJob(currentJob.value)
}

async function retryFailedJob(job: BatchImageJobRow | BatchImageJob) {
  if (!canRetry(job) || retryingBatchId.value) return
  closeMoreMenu()
  const key = apiKeyForJob(job) || keyForSelectedBatch() || requireApiKey()
  if (!key) return
  retryingBatchId.value = job.id
  try {
    const sourceItems = await ensureItemsForRetry(key.key, job)
    // Every image is charged: ask only for the job's own failures that no retry has made up for.
    const made = new Set(sourceItems.filter(isSuccessfulImageItem).map(item => retrySourceCustomID(item.custom_id)))
    const failedItems = sourceItems
      .filter(item => item.status === 'failed' && item.batch_id === job.id && !made.has(retrySourceCustomID(item.custom_id)))
      .map(item => ({ custom_id: retryCustomID(item.custom_id), prompt: String(item.prompt_preview || '').trim() }))
      .filter(item => item.prompt)
    if (failedItems.length === 0) {
      appStore.showError(batchImageText('retryMissingPrompts'))
      return
    }
    const retryJob = await submitOnce(
      key,
      {
        model: job.model,
        task_name: `${job.task_name || defaultTaskName()} ${t('batchImage.messages.retryTaskNameSuffix')}`,
        parent_batch_id: rootBatchIdForRetry(job),
        provider: job.provider,
        image_size: '1K',
        response_mime_type: form.responseMimeType,
        items: failedItems,
      },
      `sub2api-ui-retry-${job.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      [job.id, failedItems.map(item => retrySourceCustomID(item.custom_id))],
    )
    if (disposed) return
    closeDetail()
    currentJob.value = retryJob
    selectedBatchId.value = retryJob.id
    selectedBatchApiKeyId.value = key.id
    items.value = []
    upsertJob(retryJob)
    if (retryJob.parent_batch_id) {
      expandedParentIds.value = new Set([...expandedParentIds.value, retryJob.parent_batch_id])
    }
    appStore.showSuccess(batchImageText('retrySubmitted'))
    void loadItems()
    startPolling()
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('retryFailed')))
  } finally {
    retryingBatchId.value = ''
  }
}

/** The items of a job's whole family, a main job's as the detail dialog shows them. */
async function ensureItemsForRetry(apiKey: string, job: BatchImageJobRow | BatchImageJob): Promise<BatchImageDetailItem[]> {
  const root = rootBatchIdForRetry(job)
  if (job.id === root && selectedBatchId.value === root && items.value.length > 0) {
    return items.value
  }
  const ids = [...new Set([root, ...(childrenByParent.value.get(root) || []).map(child => child.id), job.id])]
  // The record of another member may have been deleted since: then it has nothing to say.
  const gone = (id: string) => (error: any) => { if (id !== job.id && error?.status === 404) return { data: [] as BatchImageItem[] }; throw error }
  const lists = await Promise.all(ids.map(id => listBatchImageItems(apiKey, id).catch(gone(id))))
  return lists.flatMap((list, index) => (list.data || []).map(item => ({ ...item, batch_id: ids[index], source_task_name: '' })))
}

/** A submission whose answer never came: the service may have taken it. Sent again unchanged it is the same request with the
    same key, and the service returns the job it has made instead of making, and charging, a second one. */
let unanswered: { wish: string; body: BatchImageSubmitRequest; key: string } | null = null
async function submitOnce(apiKey: ApiKey, body: BatchImageSubmitRequest, key: string, wish: unknown) {
  const of = JSON.stringify([apiKey.id, wish])
  const request = unanswered?.wish === of ? unanswered : { wish: of, body, key }
  try {
    const job = await submitBatchImageJob(apiKey.key, request.body, request.key)
    unanswered = null
    return job
  } catch (error: any) {
    // The service's own refusal carries its code; a lost connection has no status, a gateway's error only the number.
    unanswered = !error?.status || (error.status >= 500 && error.code === error.status) ? request : null
    throw error
  }
}

function retryCustomID(customID: string) {
  const base = String(customID || 'item').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'item'
  return `${base}_retry_${Date.now().toString(36)}`
}

function rootBatchIdForRetry(job: BatchImageJobRow | BatchImageJob) {
  return job.parent_batch_id || job.id
}

async function downloadJob(job: (BatchImageJobRow | Pick<BatchImageJob, 'id'>)) {
  if (downloading.value) return
  closeMoreMenu()
  applyJobApiKey(job)
  const key = apiKeyForJob(job) || requireApiKey()
  if (!key) return
  downloading.value = true
  downloadingBatchId.value = job.id
  try {
    const blob = await downloadBatchImageZip(key.key, job.id)
    saveBlob(blob, `${job.id}.zip`)
    markJobDownloaded(job.id)
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('downloadFailed')))
  } finally {
    downloading.value = false
    downloadingBatchId.value = ''
  }
}

async function downloadSelectedJobs() {
  if (bulkDownloading.value || selectedDownloadableRows.value.length === 0) return
  bulkDownloading.value = true
  try {
    for (const row of selectedDownloadableRows.value) {
      const key = apiKeyForJob(row)
      if (!key) continue
      downloading.value = true
      downloadingBatchId.value = row.id
      const blob = await downloadBatchImageZip(key.key, row.id)
      saveBlob(blob, `${row.id}.zip`)
      markJobDownloaded(row.id)
    }
    appStore.showSuccess(batchImageText('batchDownloadStarted'))
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('downloadFailed')))
  } finally {
    bulkDownloading.value = false
    downloading.value = false
    downloadingBatchId.value = ''
  }
}

async function deleteJob(job: BatchImageJobRow) {
  if (!canDeleteRecord(job) || deletingBatchId.value) return
  closeMoreMenu()
  const key = apiKeyForJob(job)
  if (!key) return
  if (!await confirmAction({
    title: t('batchImage.actions.deleteRecords'),
    message: batchImageText('deleteConfirm'),
    subject: jobName(job),
    confirmText: t('batchImage.actions.deleteRecords'),
    danger: true
  })) return
  deletingBatchId.value = job.id
  try {
    await deleteBatchImageJobRecord(key.key, job.id)
    removeJobFromList(job.id)
    appStore.showSuccess(batchImageText('deleted'))
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('deleteFailed')))
  } finally {
    deletingBatchId.value = ''
  }
}

async function deleteSelectedJobs() {
  const rows = selectedRows.value.filter(job => canDeleteRecord(job))
  if (bulkDeleting.value || rows.length === 0) return
  if (!await confirmAction({
    title: t('batchImage.actions.deleteRecords'),
    message: batchImageText('deleteSelectedConfirm'),
    subject: t('batchImage.list.selectedJobs', { count: rows.length }, rows.length),
    confirmText: t('batchImage.actions.deleteRecords'),
    danger: true
  })) return
  bulkDeleting.value = true
  try {
    for (const row of rows) {
      const key = apiKeyForJob(row)
      if (!key) continue
      deletingBatchId.value = row.id
      await deleteBatchImageJobRecord(key.key, row.id)
      removeJobFromList(row.id)
    }
    appStore.showSuccess(batchImageText('deleted'))
  } catch (error: any) {
    appStore.showError(batchImageErrorMessage(error, batchImageText('deleteFailed')))
  } finally {
    bulkDeleting.value = false
    deletingBatchId.value = ''
  }
}

function markJobDownloaded(batchId: string) {
  const downloadedAt = Math.floor(Date.now() / 1000)
  batchJobs.value = batchJobs.value.map(job => job.id === batchId ? { ...job, downloaded_at: job.downloaded_at || downloadedAt } : job)
  if (currentJob.value?.id === batchId && !currentJob.value.downloaded_at) {
    currentJob.value = { ...currentJob.value, downloaded_at: downloadedAt }
  }
}

function removeJobFromList(batchId: string) {
  batchJobs.value = batchJobs.value.filter(job => job.id !== batchId)
  toggleJobSelection(batchId, false)
  if (currentJob.value?.id === batchId) closeDetail()
}

function canLoadItemPreview(item: BatchImageItem) {
  return (item.status === 'succeeded' || item.status === 'success') && item.image_count > 0
}

function isSuccessfulImageItem(item: Pick<BatchImageItem, 'status' | 'image_count'>) {
  return (item.status === 'succeeded' || item.status === 'success') && item.image_count > 0
}

function detailRootBatchId() {
  return currentJob.value?.parent_batch_id || selectedBatchId.value || currentJob.value?.id || ''
}

/** The failures of a job that one of its retries has made up for since. */
function recoveredCustomIds(list: BatchImageDetailItem[], rootBatchId: string) {
  const ids = new Set<string>()
  if (!rootBatchId) return ids
  for (const item of list) {
    if (!item.batch_id || item.batch_id === rootBatchId || !isSuccessfulImageItem(item)) continue
    const sourceCustomID = retrySourceCustomID(item.custom_id)
    if (sourceCustomID) ids.add(sourceCustomID)
  }
  return ids
}

function retrySourceCustomID(customID: string) {
  return String(customID || '').replace(/(?:_retry_[a-z0-9]+)+$/i, '')
}

function isRecoveredOriginalFailure(item: BatchImageDetailItem) {
  const rootBatchId = detailRootBatchId()
  return Boolean(
    rootBatchId
    && item.batch_id === rootBatchId
    && item.status === 'failed'
    && recoveredOriginalCustomIds.value.has(item.custom_id),
  )
}

function previewCacheKey(batchId: string, customID: string, imageIndex = 0) {
  return [batchId, customID, imageIndex].map(part => encodeURIComponent(String(part))).join(':')
}

function itemPreviewKey(item: Pick<BatchImageItem, 'batch_id' | 'custom_id'>) {
  return previewCacheKey(item.batch_id || selectedBatchId.value || currentJob.value?.id || '', item.custom_id, 0)
}

async function hydrateCachedItemPreviews(detailItems: BatchImageDetailItem[], signal: AbortSignal) {
  if (!previewCache.supported) return
  const previewable = detailItems.filter(canLoadItemPreview)
  // Bound pending IndexedDB reads when a batch has hundreds of results.
  const groupSize = 8
  for (let offset = 0; offset < previewable.length && !signal.aborted; offset += groupSize) {
    await Promise.all(previewable.slice(offset, offset + groupSize).map(async item => {
      const key = itemPreviewKey(item)
      if (itemPreviewUrls[key] || previewLoadingIds.value.has(key) || previewErrorIds.value.has(key)) return
      const cached = await previewCache.read(key, signal)
      if (!cached || signal.aborted || itemPreviewUrls[key] || previewLoadingIds.value.has(key)) return
      itemPreviewUrls[key] = URL.createObjectURL(cached)
    }))
  }
}

async function createThumbnailBlob(blob: Blob): Promise<Blob> {
  const source = await loadPreviewImageSource(blob)
  const width = source.width
  const height = source.height
  const scale = Math.min(1, PREVIEW_THUMBNAIL_MAX_EDGE / Math.max(width, height))
  const targetWidth = Math.max(1, Math.round(width * scale))
  const targetHeight = Math.max(1, Math.round(height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = targetWidth
  canvas.height = targetHeight
  try {
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas unavailable')
    ctx.drawImage(source.image, 0, 0, targetWidth, targetHeight)
  } finally {
    source.close()
  }
  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((thumbnail) => {
      if (thumbnail) resolve(thumbnail)
      else reject(new Error('thumbnail unavailable'))
    }, 'image/webp', PREVIEW_THUMBNAIL_QUALITY)
  })
}

async function loadPreviewImageSource(blob: Blob): Promise<{ image: PreviewImageSource, width: number, height: number, close: () => void }> {
  if ('createImageBitmap' in window) {
    const bitmap = await window.createImageBitmap(blob)
    return {
      image: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      close: () => bitmap.close(),
    }
  }

  const url = URL.createObjectURL(blob)
  try {
    const image = await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('image unavailable'))
      img.src = url
    })
    return {
      image,
      width: image.naturalWidth || image.width,
      height: image.naturalHeight || image.height,
      close: () => URL.revokeObjectURL(url),
    }
  } catch (error) {
    URL.revokeObjectURL(url)
    throw error
  }
}

async function loadItems() {
  const batchId = selectedBatchId.value || currentJob.value?.id || ''
  if (disposed || !batchId) return
  const key = keyForSelectedBatch() || requireApiKey()
  if (!key) return
  clearItemPreviews()
  previewRequest = new AbortController()
  const { signal } = previewRequest
  loadingItems.value = true
  try {
    const jobs = detailJobsForBatch(batchId)
    const detailItems: BatchImageDetailItem[] = []
    for (let start = 0; start < jobs.length; start += concurrentReads) {
      const group = jobs.slice(start, start + concurrentReads)
      const results = await Promise.all(group.map(job => listBatchImageItems(key.key, job.id, '', signal)))
      if (signal.aborted) return
      for (const [i, result] of results.entries()) {
        const job = group[i]
        const source = detailSourceName(job, batchId)
        for (const item of result.data || []) detailItems.push({ ...item, batch_id: job.id, source_task_name: source })
      }
    }
    items.value = detailItems
    void hydrateCachedItemPreviews(detailItems, signal)
  } catch (error: any) {
    if (!signal.aborted) appStore.showError(batchImageErrorMessage(error, batchImageText('loadItemsFailed')))
  } finally {
    if (!signal.aborted) loadingItems.value = false
  }
}

function detailJobsForBatch(batchId: string): BatchImageJobRow[] {
  const row = batchJobs.value.find(job => job.id === batchId)
  const base = row || (currentJob.value && currentJob.value.id === batchId ? toJobRow(currentJob.value, keyForSelectedBatch() || selectedApiKey.value) : null)
  if (!base) return []
  if (base.parent_batch_id) return [base]
  return [base, ...(childrenByParent.value.get(base.id) || [])]
}

function detailSourceName(job: Pick<BatchImageJobRow, 'id' | 'task_name' | 'parent_batch_id'>, rootBatchId: string) {
  const name = job.task_name || job.id
  if (job.id === rootBatchId) return t('batchImage.detail.mainTask', { name })
  return t('batchImage.detail.childTask', { name })
}

async function loadItemPreview(item: BatchImageItem) {
  const signal = previewRequest?.signal
  if (!signal || signal.aborted) return
  const batchId = item.batch_id || selectedBatchId.value || currentJob.value?.id || ''
  const previewKey = itemPreviewKey(item)
  if (previewLoadingIds.value.has(previewKey)) return
  if (!batchId || !canLoadItemPreview(item) || (itemPreviewUrls[previewKey] && !previewErrorIds.value.has(previewKey))) return
  const key = keyForSelectedBatch() || requireApiKey()
  if (!key) return
  const cacheKey = previewCacheKey(batchId, item.custom_id, 0)
  previewLoadingIds.value = new Set([...previewLoadingIds.value, previewKey])
  try {
    previewErrorIds.value = new Set([...previewErrorIds.value].filter(id => id !== previewKey))
    if (itemPreviewUrls[previewKey]) {
      URL.revokeObjectURL(itemPreviewUrls[previewKey])
      delete itemPreviewUrls[previewKey]
    }
    const cached = await previewCache.read(cacheKey, signal)
    if (signal.aborted) return
    if (cached) {
      itemPreviewUrls[previewKey] = URL.createObjectURL(cached)
      return
    }
    const blob = await getBatchImageItemContent(key.key, batchId, item.custom_id, 0, signal)
    if (signal.aborted) return
    const thumbnail = await createThumbnailBlob(blob).catch(() => blob)
    if (signal.aborted) return
    itemPreviewUrls[previewKey] = URL.createObjectURL(thumbnail)
    if (thumbnail !== blob || thumbnail.size <= 1024 * 1024) {
      void previewCache.put(cacheKey, thumbnail)
    }
  } catch (error: any) {
    if (signal.aborted) return
    previewErrorIds.value = new Set([...previewErrorIds.value, previewKey])
    appStore.showError(batchImageErrorMessage(error, batchImageText('loadPreviewFailed')))
  } finally {
    if (!signal.aborted) {
      const next = new Set(previewLoadingIds.value)
      next.delete(previewKey)
      previewLoadingIds.value = next
    }
  }
}

function openImagePreview(item: BatchImageItem) {
  const previewKey = itemPreviewKey(item)
  if (!itemPreviewUrls[previewKey] || previewErrorIds.value.has(previewKey)) return
  previewImageItem.value = item
}

function closeImagePreview() {
  previewImageItem.value = null
}

function handlePreviewError(customID: string) {
  if (itemPreviewUrls[customID]) {
    URL.revokeObjectURL(itemPreviewUrls[customID])
    delete itemPreviewUrls[customID]
  }
  previewErrorIds.value = new Set([...previewErrorIds.value, customID])
}

function clearItemPreviews() {
  previewRequest?.abort()
  previewRequest = null
  loadingItems.value = false
  closePromptPopover()
  for (const url of Object.values(itemPreviewUrls)) {
    if (url) URL.revokeObjectURL(url)
  }
  for (const key of Object.keys(itemPreviewUrls)) {
    delete itemPreviewUrls[key]
  }
  previewLoadingIds.value = new Set()
  previewErrorIds.value = new Set()
  previewImageItem.value = null
}

function copyInstruction() {
  void copyToClipboard(agentInstruction.value, batchImageText('copiedInstruction'))
}

function statusLabel(jobOrStatus: BatchImageStatus | Pick<BatchImageJob, 'status' | 'success_count' | 'fail_count'>) {
  const status = typeof jobOrStatus === 'string' ? jobOrStatus : jobOrStatus.status
  if (typeof jobOrStatus !== 'string' && status === 'completed' && jobOrStatus.fail_count > 0) {
    if (jobOrStatus.success_count > 0) return t('batchImage.status.partialSuccess')
    return t('batchImage.status.allFailed')
  }
  const statusKeys: Record<string, string> = {
    queued: 'queued',
    running: 'running',
    indexing: 'processingResults',
    processing_results: 'processingResults',
    settling: 'settling',
    completed: 'completed',
    failed: 'failed',
    cancelled: 'cancelled',
    output_deleted: 'outputDeleted',
  }
  const key = statusKeys[status]
  return key ? t(`batchImage.status.${key}`) : status
}

function statusBadgeClass(jobOrStatus: BatchImageStatus | Pick<BatchImageJob, 'status' | 'success_count' | 'fail_count'>) {
  const status = typeof jobOrStatus === 'string' ? jobOrStatus : jobOrStatus.status
  if (typeof jobOrStatus !== 'string' && status === 'completed' && jobOrStatus.fail_count > 0) {
    if (jobOrStatus.success_count > 0) return 'badge-warning'
    return 'badge-danger'
  }
  if (status === 'completed') return 'badge-success'
  if (status === 'failed') return 'badge-danger'
  return 'badge-gray'
}

function itemStatusLabel(status: string) {
  const statusKeys: Record<string, string> = {
    pending: 'pending',
    succeeded: 'succeeded',
    success: 'succeeded',
    failed: 'failed',
    cancelled: 'cancelled',
  }
  const key = statusKeys[status]
  return key ? t(`batchImage.itemStatus.${key}`) : status
}

function itemDisplayStatusLabel(item: BatchImageDetailItem) {
  if (isRecoveredOriginalFailure(item)) return t('batchImage.itemStatus.recovered')
  return itemStatusLabel(item.status)
}

function itemStatusBadgeClass(status: string) {
  if (status === 'succeeded' || status === 'success') return 'badge-success'
  if (status === 'failed') return 'badge-danger'
  return 'badge-gray'
}

function itemDisplayStatusBadgeClass(item: BatchImageDetailItem) {
  if (isRecoveredOriginalFailure(item)) return 'badge-gray'
  return itemStatusBadgeClass(item.status)
}

/** What the state alone does not say: why an item failed, or that a retry has made up for it. */
function itemReason(item: BatchImageDetailItem) {
  if (isRecoveredOriginalFailure(item)) return t('batchImage.itemResult.recoveredByRetry')
  if (item.error) return friendlyItemError(item.error)
  return item.status === 'failed' ? t('batchImage.itemResult.noUsableImage') : ''
}

function friendlyItemError(error: BatchImageItem['error']) {
  if (!error) return '-'
  if (error.code === 'EMPTY_IMAGE_OUTPUT') return t('batchImage.itemResult.emptyImageOutput')
  if (error.code === 'PROVIDER_ITEM_FAILED') return t('batchImage.itemResult.providerItemFailed')
  return error.message || error.code || '-'
}

function formatMoney(value: number | null | undefined) {
  if (value == null) return '-'
  return formatCny(value, 2)
}

function terminalZeroCost(job: Pick<BatchImageJob, 'status' | 'actual_cost'>) {
  return job.actual_cost === null && (job.status === 'failed' || job.status === 'cancelled')
}

function costLabel(job: Pick<BatchImageJob, 'status' | 'hold_amount' | 'actual_cost'>) {
  if (job.actual_cost !== null) return formatMoney(job.actual_cost)
  if (terminalZeroCost(job)) return formatMoney(0)
  return t('batchImage.detail.holdCost', { amount: formatMoney(job.hold_amount) })
}

type BatchImageTextKey =
  | 'loadKeysFailed'
  | 'loadModelsFailed'
  | 'loadJobsFailed'
  | 'selectApiKey'
  | 'noModelsForKey'
  | 'selectModel'
  | 'promptRequired'
  | 'submitted'
  | 'submitFailed'
  | 'refreshFailed'
  | 'cancelConfirm'
  | 'cancelled'
  | 'cancelFailed'
  | 'batchDownloadStarted'
	  | 'downloadFailed'
	  | 'retrySubmitted'
	  | 'retryFailed'
	  | 'retryMissingPrompts'
  | 'deleteConfirm'
  | 'deleteSelectedConfirm'
  | 'deleted'
  | 'deleteFailed'
	  | 'loadItemsFailed'
	  | 'loadPreviewFailed'
  | 'copiedInstruction'
  | 'loadingModels'
  | 'noModels'
  | 'noModelsHint'
  | 'noCompatibleAccount'
  | 'unsupportedProvider'
  | 'providerSubmitFailed'
  | 'vertexGcsBucketMissing'
  | 'queueFailed'
  | 'billingHoldFailed'
  | 'groupDisabled'
  | 'pricingMissing'
  | 'insufficientBalance'
  | 'invalidModel'
  | 'invalidItems'
  | 'duplicateCustomId'
  | 'promptTooLong'
  | 'invalidReferenceImage'
  | 'tooManyReferenceImages'
  | 'referenceImagesTooLarge'
  | 'tooManyOutputImages'
  | 'idempotencyConflict'
  | 'notReady'
  | 'outputDeleted'
  | 'resultMissing'
  | 'itemFailed'
  | 'itemImageIndexOutOfRange'
  | 'downloadLimited'
  | 'downloadTooLarge'
  | 'deleteNotReady'
  | 'disabled'
  | 'authRequired'
  | 'adminReference'
  | 'errorReference'

function isZhLocale() {
  return String(locale.value || '').toLowerCase().startsWith('zh')
}

function batchImageText(key: BatchImageTextKey) {
  return t(`batchImage.messages.${key}`)
}

function batchImageErrorReference(error: any) {
  const parts: string[] = []
  const code = String(error?.code || '').trim()
  const requestId = String(error?.requestId || '').trim()
  const status = String(error?.status || '').trim()
  if (code) parts.push(t('batchImage.messages.errorCodeRef', { code }))
  if (requestId) parts.push(t('batchImage.messages.requestIdRef', { id: requestId }))
  if (!code && status) parts.push(t('batchImage.messages.httpStatusRef', { status }))
  if (!parts.length) return ''
  return isZhLocale() ? '（' + parts.join('，') + '）' : ' (' + parts.join(', ') + ')'
}

function batchImageAdminError(base: string, error: any) {
  const words = base.replace(/[。.]$/, '') + batchImageErrorReference(error)
  return isZhLocale() ? `${words}。${batchImageText('adminReference')}` : `${words}. ${batchImageText('adminReference')}`
}

function batchImagePlainError(base: string) {
  return base
}

function batchImageErrorMessage(error: any, fallback: string) {
  const code = String(error?.code || '').trim()
  const message = String(error?.message || '').trim()
  if (code === 'API_KEY_REQUIRED' || code === '401') {
    return batchImagePlainError(batchImageText('authRequired'))
  }
  if (code === 'BATCH_IMAGE_NO_ACCOUNT_AVAILABLE' || /no compatible batch image account/i.test(message)) {
    return batchImageAdminError(batchImageText('noCompatibleAccount'), error)
  }
  if (code === 'BATCH_IMAGE_UNSUPPORTED_PROVIDER' || /unsupported batch image provider/i.test(message)) {
    return batchImageAdminError(batchImageText('unsupportedProvider'), error)
  }
  if (code === 'BATCH_IMAGE_VERTEX_GCS_BUCKET_MISSING' || code === 'VERTEX_MANAGED_GCS_BUCKET_MISSING') {
    return batchImageAdminError(batchImageText('vertexGcsBucketMissing'), error)
  }
  if (
    code === 'BATCH_IMAGE_PROVIDER_SUBMIT_FAILED' ||
    code === 'BATCH_IMAGE_PROVIDER_MISSING_API_KEY' ||
    code === 'BATCH_IMAGE_PROVIDER_MISSING_SERVICE_ACCOUNT' ||
    code === 'BATCH_IMAGE_PROVIDER_UNSUPPORTED_ACCOUNT'
  ) {
    return batchImageAdminError(batchImageText('providerSubmitFailed'), error)
  }
  if (code === 'BATCH_IMAGE_QUEUE_FAILED' || code === 'BATCH_IMAGE_QUEUE_NOT_CONFIGURED') {
    return batchImageAdminError(batchImageText('queueFailed'), error)
  }
  if (code === 'BATCH_IMAGE_BILLING_HOLD_FAILED') {
    return batchImageAdminError(batchImageText('billingHoldFailed'), error)
  }
  if (code === 'BATCH_IMAGE_GROUP_DISABLED') {
    return batchImagePlainError(batchImageText('groupDisabled'))
  }
  if (code === 'BATCH_IMAGE_SETTLEMENT_PRICING_MISSING') {
    return batchImageAdminError(batchImageText('pricingMissing'), error)
  }
  if (code === 'BATCH_IMAGE_INSUFFICIENT_BALANCE') {
    return batchImagePlainError(batchImageText('insufficientBalance'))
  }
  if (code === 'BATCH_IMAGE_INVALID_MODEL') {
    return batchImageText('invalidModel')
  }
  if (code === 'BATCH_IMAGE_INVALID_ITEMS') {
    return batchImageText('invalidItems')
  }
  if (code === 'BATCH_IMAGE_DUPLICATE_CUSTOM_ID') {
    return batchImageText('duplicateCustomId')
  }
  if (code === 'BATCH_IMAGE_PROMPT_TOO_LONG') {
    return batchImageText('promptTooLong')
  }
  if (code === 'BATCH_IMAGE_INVALID_REFERENCE_IMAGE') {
    return batchImageText('invalidReferenceImage')
  }
  if (code === 'BATCH_IMAGE_TOO_MANY_REFERENCE_IMAGES') {
    return batchImageText('tooManyReferenceImages')
  }
  if (code === 'BATCH_IMAGE_REFERENCE_IMAGES_TOO_LARGE') {
    return batchImageText('referenceImagesTooLarge')
  }
  if (code === 'BATCH_IMAGE_TOO_MANY_OUTPUT_IMAGES') {
    return batchImageText('tooManyOutputImages')
  }
  if (code === 'BATCH_IMAGE_IDEMPOTENCY_CONFLICT') {
    return batchImagePlainError(batchImageText('idempotencyConflict'))
  }
  if (code === 'BATCH_IMAGE_NOT_READY') {
    return batchImageText('notReady')
  }
  if (code === 'BATCH_IMAGE_OUTPUT_DELETED') {
    return batchImageText('outputDeleted')
  }
  if (code === 'BATCH_IMAGE_RESULT_MISSING') {
    return batchImageAdminError(batchImageText('resultMissing'), error)
  }
  if (code === 'BATCH_IMAGE_ITEM_FAILED') {
    return batchImagePlainError(batchImageText('itemFailed'))
  }
  if (code === 'BATCH_IMAGE_ITEM_IMAGE_INDEX_OUT_OF_RANGE') {
    return batchImagePlainError(batchImageText('itemImageIndexOutOfRange'))
  }
  if (code === 'BATCH_IMAGE_DOWNLOAD_LIMITED') {
    return batchImageText('downloadLimited')
  }
  if (code === 'BATCH_IMAGE_DOWNLOAD_TOO_LARGE') {
    return batchImageText('downloadTooLarge')
  }
  if (code === 'BATCH_IMAGE_RECORD_DELETE_NOT_READY') {
    return batchImagePlainError(batchImageText('deleteNotReady'))
  }
  if (code === 'BATCH_IMAGE_DISABLED') {
    return batchImageAdminError(batchImageText('disabled'), error)
  }
  if (code === 'INTERNAL_ERROR' || code === '500') {
    return batchImageAdminError(fallback, error)
  }
  if (isZhLocale()) {
    const detail = message ? `${batchImageText('errorReference')}：${message}` : batchImageText('adminReference')
    return `${fallback}。${detail}${batchImageErrorReference(error)}`
  }
  return message || fallback
}

function formatDate(timestamp: number) {
  if (!timestamp) return ''
  return formatDateTimeToMinute(new Date(timestamp * 1000))
}

/** A job sent without a name is called by its time; then the time is not said a second time. The browser wrote that name a moment
    before the service noted its own time, so what tells it is its form: six numbers and nothing else. */
function isNamed(job: Pick<BatchImageJob, 'task_name'>) {
  const name = job.task_name || ''
  return !!name && !(/^[\d\s/.,:年月日时分秒上下午오전후APMapm-]+$/.test(name) && name.match(/\d+/g)?.length === 6)
}
function jobName(job: Pick<BatchImageJob, 'task_name' | 'created_at'>) {
  return isNamed(job) ? job.task_name || '' : formatDate(job.created_at)
}

function defaultTaskName(timestamp?: number) {
  const date = timestamp ? new Date(timestamp * 1000) : new Date()
  return date.toLocaleString()
}

onMounted(() => {
  void appStore.fetchPublicSettings()
  void refreshPage()
  if (previewCache.supported) {
    void previewCache.prune()
    previewCacheCleanupTimer = setInterval(() => { void previewCache.prune() }, 60 * 60 * 1000)
  }
})

watch([showCreateModal, selectedApiKey], ([open, key], [, previousKey], onCleanup) => {
  availableBatchImageModels.value = []
  loadingModels.value = false
  modelLoadError.value = ''
  if (key?.id !== previousKey?.id) form.model = ''
  if (!open || !key) return
  const request = new AbortController()
  onCleanup(() => request.abort())
  void loadAvailableModels(key, request.signal)
})

watch(
  () => form.model,
  () => {
    stopReferenceRead()
    const limit = selectedModelReferenceLimit.value
    if (limit <= 0) {
      referenceImageDrafts.value = []
      return
    }
    if (referenceImageDrafts.value.length > limit) {
      referenceImageDrafts.value = referenceImageDrafts.value.slice(0, limit)
    }
  },
)

onBeforeUnmount(() => {
  disposed = true
  keyRequest?.abort()
  listRequest?.abort()
  stopReferenceRead()
  closeDetail()
  previewCache.close()
  if (previewCacheCleanupTimer) {
    clearInterval(previewCacheCleanupTimer)
    previewCacheCleanupTimer = null
  }
})
</script>

<style scoped>
/* The list: a job's name and its time, the model and its key, then what came of it. Every cell keeps to its lines. */
.batch-line, .batch-name { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body .batch-name:not(#ag) { min-height: 0; padding: 0; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); text-align: left; }
.batch-name:is(:hover, :focus-visible) { text-decoration: underline; text-underline-offset: 4px; }
.batch-when { display: flex; flex-wrap: wrap; gap: 0 var(--ag-space-04); }
:root body .batch-children:not(#ag) { min-height: 0; padding: 0; font-size: inherit; line-height: inherit; text-decoration: underline; text-underline-offset: 4px; }
.batch-counts, .batch-cost, .batch-downloaded { font-variant-numeric: tabular-nums; }
/* Each column is as wide as what it has to say on one line: a whole model name, a state, a sum of nine digits, a day; the
   job's name takes the rest. */
:root body .batch-page :deep(.table-wrapper tr > [data-column='id']):not(#ag):not(#ag) { width: auto; }
:root body .batch-page :deep(.table-wrapper tr > [data-column='model']):not(#ag):not(#ag) { width: 236px; }
:root body .batch-page :deep(.table-wrapper tr > [data-column='status']):not(#ag):not(#ag) { width: 152px; }
:root body .batch-page :deep(.table-wrapper tr > [data-column='counts']):not(#ag):not(#ag) { width: 88px; }
:root body .batch-page :deep(.table-wrapper tr > :is([data-column='cost'], [data-column='downloaded'])):not(#ag):not(#ag) { width: 108px; }
:root body .batch-page :deep(.table-wrapper td:is([data-column='model'], [data-column='status'], [data-column='counts'], [data-column='cost'], [data-column='downloaded'])):not(#ag):not(#ag) { padding-inline: var(--ag-space-02) !important; }
/* A sum in hold stands as its word over the sum: a number is never broken. */
.batch-cost { overflow-wrap: normal; word-break: keep-all; }
/* A time stands as date over hour, as in every other list. */
.batch-page :deep(td[data-column='downloaded'] .batch-downloaded) { display: inline-block; max-width: 11ch; }

/* A job: its readings, then its items on the lines of any list. Names stand on one line and so do the readings, also beside the
   room that counts what failed. */
:root body .batch-readings :deep(.reading-cell):not(#ag):not(#ag) { justify-content: flex-start; padding-top: var(--ag-space-06); }
.batch-items { container: batch-items / inline-size; background: var(--ag-paper); }
.batch-items table { width: 100%; table-layout: fixed; border-collapse: collapse; font-variant-numeric: tabular-nums; }
:root body .batch-items th:not(#ag), :root body .batch-items td:not(#ag) { height: var(--ag-row-list-tall); padding: var(--ag-space-03); border: 0 !important; background: transparent !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; vertical-align: middle; overflow-wrap: anywhere; }
/* The head of this table is the head of every list: 48px on the second paper, the column's name in 600. */
:root body .batch-items th:not(#ag) { height: var(--ag-band); background: var(--ag-paper-2) !important; font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
:root body .batch-items tr:not(#ag) { border: 0 !important; border-bottom: 1px solid var(--ag-wall) !important; }
:root body .batch-items tbody tr:last-child:not(#ag) { border-bottom: 0 !important; }
:root body .batch-items tr > :first-child:not(#ag) { width: 20%; padding-inline-start: var(--ag-space-06); text-align: left; }
:root body .batch-items tr > :nth-child(2):not(#ag) { width: 30%; }
:root body .batch-items tr > :nth-child(3):not(#ag) { width: 12%; }
:root body .batch-items tr > :nth-child(4):not(#ag) { width: 10%; }
:root body .batch-items tr > :last-child:not(#ag) { padding-inline-end: var(--ag-space-06); text-align: right; }
:root body .batch-items td:first-child:not(#ag) { font-size: var(--ag-type-body); font-weight: 600; line-height: var(--ag-lead-body); }
/* Beside a prompt of two lines a long number has two as well. */
.batch-items td:first-child > .batch-line { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; white-space: normal; overflow-wrap: anywhere; }
:root body .batch-items td:nth-child(5):not(#ag) { text-wrap: balance; }
:root body .batch-items td:last-child > .batch-preview:not(#ag):not(#ag) { display: flex; justify-content: flex-end; margin: 0 0 0 auto; }
:root body .batch-items tr[data-recovered] > td:not(#ag) { color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .batch-prompt-trigger:not(#ag) { display: -webkit-box; max-width: 100%; min-height: 0; margin-inline: auto; padding: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 2; font-size: inherit; line-height: inherit; text-align: center; overflow-wrap: anywhere; }
.batch-prompt-trigger:is(:hover, :focus-visible) { text-decoration: underline; text-underline-offset: 4px; }
.batch-prompt-trigger:focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: var(--ag-focus); }
.batch-preview { display: flex; align-items: center; justify-content: center; width: var(--ag-size-lg); height: var(--ag-size-lg); margin-inline: auto; padding: 0; }
.batch-preview > img { width: 100%; height: 100%; object-fit: cover; }
button.batch-preview:not(:disabled):hover { background: var(--ag-hover); }
button.batch-preview:not(:disabled):focus-visible { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }
@container batch-items (max-width: 859px) {
  .batch-items table, .batch-items tbody { display: block; }
  .batch-items thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  :root body .batch-items thead th:not(#ag):not(#ag) { width: auto; overflow-wrap: normal; }
  .batch-items tbody tr { display: grid; grid-template-columns: minmax(0, 1fr) auto; grid-template-areas: 'id status' 'prompt image' 'reason reason'; align-items: center; gap: var(--ag-space-02) var(--ag-space-05); padding: var(--ag-space-05); }
  :root body .batch-items tr > td:not(#ag):not(#ag) { display: block; width: auto; height: auto; min-width: 0; padding: 0; text-align: left; }
  .batch-items td:nth-child(1) { grid-area: id; }
  .batch-items td:nth-child(2) { grid-area: prompt; }
  .batch-items td:nth-child(3) { grid-area: status; justify-self: end; }
  .batch-items td:nth-child(4) { grid-area: image; }
  .batch-items td:nth-child(5) { grid-area: reason; }
  :root body .batch-items .batch-prompt-trigger:not(#ag):not(#ag) { margin: 0; font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: left; }
  :root body .batch-items td[data-empty]:not(#ag):not(#ag) { visibility: hidden; height: 0; margin-top: calc(var(--ag-space-02) * -1); overflow: hidden; }
  :root body .batch-items .batch-preview:not(#ag):not(#ag) { display: flex; justify-content: flex-end; margin: 0 0 0 auto; }
}
.batch-figure { display: grid; justify-items: center; gap: var(--ag-space-05); margin: 0; }
.batch-figure > img { max-width: 100%; max-height: 70vh; object-fit: contain; }
:root body .batch-figure > figcaption:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); text-align: center; text-wrap: balance; }

/* A new job */
.batch-prompt-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ag-gap-field) var(--ag-gap-column); }
:root body .batch-warn:not(#ag), :root body .batch-readings :deep(.batch-warn):not(#ag) { color: var(--ag-warn-ink) !important; }
:root body .batch-readings :deep(.batch-crit):not(#ag) { color: var(--ag-crit-ink) !important; }
/* A file picker drawn as a button keeps the button's height. */
:root body .batch-add-reference:not(#ag) { height: var(--ag-control); padding-block: 0; }
.batch-add-reference:focus-within { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -5px; }
:root body .batch-add-reference[data-disabled]:not(#ag) { pointer-events: none; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
/* What is attached and what is added are rows: the name at the left wall, the way out at the right. Its mark, not its square,
   stands on the line of the fields. */
.batch-refs { margin: 0; padding: 0; list-style: none; }
.batch-refs > li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: var(--ag-space-04); min-height: var(--ag-control); }
:root body .batch-refs > li + li:not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
.batch-refs span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:root body :is(.batch-refs, .batch-prompts) button:not(#ag) { display: flex; align-items: center; justify-content: center; width: var(--ag-control); height: var(--ag-control); margin-inline-end: calc((var(--ag-icon-control) - var(--ag-control)) / 2); }
:is(.batch-refs, .batch-prompts) button:hover { background: var(--ag-hover); }
:root body :is(.batch-refs, .batch-prompts) button:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(var(--ag-focus) * -1); }
.batch-prompts { margin: 0; padding: 0; list-style: none; }
.batch-prompts > li { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; column-gap: var(--ag-space-04); min-height: var(--ag-row-list-tall); padding: var(--ag-space-03) var(--ag-pad-room); }
:root body .batch-prompts > li + li:not(#ag) { border-top: 1px solid var(--ag-wall) !important; }
.batch-prompt-id { display: flex; flex-wrap: wrap; gap: 0 var(--ag-space-04); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
.batch-prompts p { display: -webkit-box; margin: 0; overflow: hidden; -webkit-box-orient: vertical; -webkit-line-clamp: 3; overflow-wrap: anywhere; white-space: pre-line; }
/* What a press costs is a sentence to be read, not a note. */
.batch-terms { margin: 0; padding: var(--ag-space-05) var(--ag-pad-room); text-align: center; text-wrap: balance; }

/* The guide */
.batch-steps { margin: 0; padding: 0; list-style: none; }
.batch-steps > li { justify-content: flex-start; gap: var(--ag-space-03); min-height: calc(var(--ag-space-05) * 8); text-wrap: balance; }
:root body .batch-steps strong:not(#ag) { font-size: var(--ag-type-heading); line-height: var(--ag-lead-heading); font-variant-numeric: tabular-nums; }
.batch-steps span { max-width: 44ch; }
.batch-failed { flex-direction: column; gap: var(--ag-space-05); }
:root body .batch-guide:not(#ag) { display: block; width: 100%; height: calc(var(--ag-pad-room) + 20 * var(--ag-lead-caption)); padding: var(--ag-pad-room); border: 0 !important; background: var(--ag-paper) !important; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); resize: vertical; }
:root body .batch-guide:focus-visible:not(#ag) { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: -4px; }

.batch-prompt-popover { user-select: text; }
.batch-prompt-text { margin: 0; padding: var(--ag-space-05); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); white-space: pre-wrap; overflow-wrap: anywhere; }
:root body .batch-prompt-popover .ag-floor:not(#ag):not(#ag) { margin: 0; padding: 0 var(--ag-space-05) var(--ag-space-05); }
@media (max-width: 767px) {
  .batch-prompt-fields { grid-template-columns: minmax(0, 1fr); }
  :root body .batch-figure > figcaption:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); }
}
/* Chinese lines break after a mark, never inside a word. */
:root:lang(zh) body .batch-steps > li:not(#ag), :root:lang(zh) body .batch-terms:not(#ag), :root:lang(zh) body .batch-figure > figcaption:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; }
</style>
