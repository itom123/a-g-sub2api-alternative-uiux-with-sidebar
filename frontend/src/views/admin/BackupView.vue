<template>
  <!-- The backups themselves, then when they are made and where they are kept: sections of the settings frame. -->
  <div class="ag-sections">
    <SetSection :level="2" :title="t('admin.backup.operations.title')" bare>
      <template #left>
        <RefreshButton :loading="loadingBackups" @refresh="loadBackups" />
      </template>
      <div ref="recordsFrame" class="ag-sections">
        <!-- A backup by hand: how long it is kept and the act, twins on the axis. -->
        <div class="ag-floor backup-make">
          <label class="backup-expiry">
            <span>{{ t('admin.backup.operations.expireDays') }}</span>
            <input v-model.number="manualExpireDays" type="number" min="0" class="input" />
          </label>
          <button type="button" class="btn btn-primary" :disabled="creatingBackup" @click="createBackup">
            {{ creatingBackup ? t('admin.backup.operations.backing') : t('admin.backup.operations.createBackup') }}
          </button>
        </div>
        <DataTable
          class="backup-records"
          :cards="compactCards"
          :columns="recordColumns"
          :data="visibleBackups"
          :loading="loadingBackups && !backups.length"
          row-key="id"
          selectable
          :selected-keys="bulk.ids"
          :selection-label="(record: BackupRecord) => t('common.selectRow', { name: record.file_name || record.id })"
          @update:selected-keys="bulk.setIds"
        >
          <!-- The name turns after a dash, in a row on two lines, as the times beside it. -->
          <template #cell-file_name="{ row, mobile }">
            <span class="[overflow-wrap:anywhere]" :class="mobile ? 'block' : 'line-clamp-2'" :title="`${row.file_name} · ID ${row.id}`"><template v-for="(part, index) in breakAfter(row.file_name, '_-')" :key="index"><wbr v-if="index" />{{ part }}</template></span>
          </template>
          <template #cell-status="{ row }">
            <span class="badge" :class="statusClass(row.status)" :title="row.error_message || undefined">
              {{ row.status === 'running' && row.progress
                ? t(`admin.backup.progress.${row.progress}`)
                : t(`admin.backup.status.${row.status}`) }}
            </span>
          </template>
          <template #cell-size_bytes="{ row }">
            <span class="ag-cell-lines">
              <span>{{ formatSize(row.size_bytes) }}</span>
              <span v-if="row.parts?.length > 1">{{ t('admin.backup.partsCount', { count: row.parts.length }) }}</span>
            </span>
          </template>
          <template #cell-started_at="{ row }"><span class="ag-cell-lines"><span v-for="part in timeParts(row.started_at)" :key="part">{{ part }}</span></span></template>
          <template #cell-expires_at="{ row }">
            <span v-if="row.monthly_archive" class="backup-keep">{{ row.monthly_archive.retain_count === 0 ? t('admin.backup.archive.forever') : t('admin.backup.archive.retainLatest', { count: row.monthly_archive.retain_count }) }}</span>
            <span v-else-if="row.expires_at" class="ag-cell-lines"><span v-for="part in timeParts(row.expires_at)" :key="part">{{ part }}</span></span>
            <template v-else>{{ t('admin.backup.neverExpire') }}</template>
          </template>
          <template #cell-triggered_by="{ row }">
            <span v-if="row.monthly_archive" class="ag-cell-lines" :title="row.monthly_archive.dates.join(' / ')">
              <span>{{ t('admin.backup.archive.badge') }}</span>
              <span class="max-w-full truncate">{{ row.monthly_archive.dates.map((date: string) => date.slice(5)).join(' / ') }}</span>
            </span>
            <template v-else>{{ row.triggered_by === 'scheduled' ? t('admin.backup.trigger.scheduled') : t('admin.backup.trigger.manual') }}</template>
          </template>
          <template #cell-actions="{ row, mobile }">
            <RowActions
              :mobile="mobile"
              :label="`${t('common.actions')} · ${row.file_name}`"
              :actions="[
                row.status === 'completed' && { key: 'download', icon: 'download', label: t('admin.backup.actions.download'), onSelect: () => downloadBackup(row.id) },
                row.status === 'completed' && { key: 'restore', icon: 'database', label: t('admin.backup.actions.restore'), busy: restoringId === row.id, onSelect: () => restoreBackup(row.id) },
                row.status !== 'running' && { key: 'delete', icon: 'trash', label: t('common.delete'), tone: 'danger', onSelect: () => removeBackup(row.id) }
              ]"
            />
          </template>
          <template #empty><EmptyState :role="backupsFailed ? 'alert' : 'status'" :title="t(backupsFailed ? 'admin.backup.loadFailed' : 'admin.backup.empty')" :retry="backupsFailed" @retry="loadBackups" /></template>
        </DataTable>
        <BulkBand :list="bulk" :acts="bulkActs" />
      </div>
      <template v-if="backups.length > 8" #foot>
        <button type="button" class="btn btn-secondary" data-testid="backup-show-all" :aria-expanded="allBackupsShown" @click="allBackupsShown = !allBackupsShown">
          {{ allBackupsShown ? t('common.collapse') : t('admin.backup.showAll', { count: backups.length }) }}
          <span v-if="foldedFailures" class="badge badge-danger">{{ t('admin.backup.status.failed') }} {{ foldedFailures }}</span>
        </button>
      </template>
    </SetSection>

    <!-- Retention runs after a scheduled backup, so with the schedule off none of these rules does anything. -->
    <SetSection :level="2" :title="t('admin.backup.schedule.title')" bare data-testid="backup-schedule">
      <template v-if="!scheduleCopy.lost" #right>
        <Toggle v-model="scheduleForm.enabled" compact data-testid="backup-schedule-enabled" :disabled="!scheduleCopy.ready" :aria-label="t('admin.backup.schedule.enabled')" />
      </template>
      <template v-if="!scheduleCopy.ready || scheduleForm.enabled" #default>
        <div class="ag-sections">
          <SectionState v-if="!scheduleCopy.ready" :lost="scheduleCopy.lost" />
          <template v-else>
            <div class="ag-form">
              <div class="ag-wide">
                <label :for="`${fieldId}-schedule-form-cron-expr`" class="input-label">{{ t('admin.backup.schedule.cronExpr') }}</label>
                <input :id="`${fieldId}-schedule-form-cron-expr`" v-model="scheduleForm.cron_expr" class="input" placeholder="0 2 * * *" />
                <p class="input-hint">{{ t('admin.backup.schedule.cronHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-schedule-form-retain-days`" class="input-label">{{ t('admin.backup.schedule.retainDays') }}</label>
                <input :id="`${fieldId}-schedule-form-retain-days`" v-model.number="scheduleForm.retain_days" data-testid="backup-retain-days" type="number" min="0" step="1" class="input" />
                <p class="input-hint">{{ t('admin.backup.schedule.retainDaysHint') }}</p>
              </div>
              <div>
                <label :for="`${fieldId}-schedule-form-retain-count`" class="input-label">{{ t('admin.backup.schedule.retainCount') }}</label>
                <input :id="`${fieldId}-schedule-form-retain-count`" v-model.number="scheduleForm.retain_count" data-testid="backup-retain-count" type="number" min="0" step="1" class="input" />
                <p class="input-hint">{{ t('admin.backup.schedule.retainCountHint') }} {{ t('admin.backup.schedule.ordinaryHint') }}</p>
              </div>
            </div>
            <BackupArchiveSettings v-model="archiveForm" />
            <!-- What will be deleted and what stays, in one line that follows the fields. -->
            <p v-if="scheduleValidationError" class="backup-effect" data-tone="crit" role="alert">{{ scheduleValidationError }}</p>
            <p v-else class="backup-effect" data-testid="backup-effect" aria-live="polite" :aria-label="`${t('admin.backup.schedule.preview')}: ${retentionPreview}`">{{ retentionPreview }}</p>
          </template>
        </div>
      </template>
      <template #foot>
        <SectionSave :lost="scheduleCopy.lost" :changed="scheduleCopy.changed && !scheduleValidationError" :saving="savingSchedule" @save="saveSchedule" @retry="loadSchedule" />
      </template>
    </SetSection>

    <SetSection :level="2" :title="t('admin.backup.s3.title')">
      <template #right>
        <button type="button" class="btn btn-secondary" @click="showR2Guide = true">{{ t('admin.backup.r2Guide.title') }}</button>
      </template>
      <SectionState v-if="!s3Copy.ready" :lost="s3Copy.lost" />
      <template v-else>
        <div>
          <label :for="`${fieldId}-s3-form-endpoint`" class="input-label">{{ t('admin.backup.s3.endpoint') }}</label>
          <input :id="`${fieldId}-s3-form-endpoint`" v-model="s3Form.endpoint" class="input" placeholder="https://s3.example" />
        </div>
        <div>
          <label :for="`${fieldId}-s3-form-region`" class="input-label">{{ t('admin.backup.s3.region') }}</label>
          <input :id="`${fieldId}-s3-form-region`" v-model="s3Form.region" class="input" placeholder="auto" />
        </div>
        <div>
          <label :for="`${fieldId}-s3-form-bucket`" class="input-label">{{ t('admin.backup.s3.bucket') }}</label>
          <input :id="`${fieldId}-s3-form-bucket`" v-model="s3Form.bucket" class="input" />
        </div>
        <div>
          <label :for="`${fieldId}-s3-form-prefix`" class="input-label">{{ t('admin.backup.s3.prefix') }}</label>
          <input :id="`${fieldId}-s3-form-prefix`" v-model="s3Form.prefix" class="input" placeholder="backups/" />
        </div>
        <div>
          <label :for="`${fieldId}-s3-form-access-key-id`" class="input-label">{{ t('admin.backup.s3.accessKeyId') }}</label>
          <input :id="`${fieldId}-s3-form-access-key-id`" v-model="s3Form.access_key_id" class="input" />
        </div>
        <div>
          <label :for="`${fieldId}-s3-form-secret-access-key`" class="input-label">{{ t('admin.backup.s3.secretAccessKey') }}</label>
          <input :id="`${fieldId}-s3-form-secret-access-key`" v-model="s3Form.secret_access_key" type="password" class="input" :placeholder="s3SecretConfigured ? t('admin.backup.s3.secretConfigured') : ''" />
        </div>
        <SettingRow class="ag-wide" :label="t('admin.backup.s3.forcePathStyle')">
          <Toggle v-model="s3Form.force_path_style" compact :aria-label="t('admin.backup.s3.forcePathStyle')" />
        </SettingRow>
      </template>
      <template #foot>
        <button v-if="!s3Copy.lost" type="button" class="btn btn-secondary" :disabled="testingS3 || !s3Copy.ready" @click="testS3">
          {{ testingS3 ? t('common.loading') : t('admin.backup.s3.testConnection') }}
        </button>
        <SectionSave :lost="s3Copy.lost" :changed="s3Copy.changed" :saving="savingS3" @save="saveS3Config" @retry="loadS3Config" />
      </template>
    </SetSection>

    <!-- Async image object storage -->
    <SetSection :level="2" :title="t('admin.backup.imageStorage.title')">
      <template v-if="!imageStorageCopy.lost" #right>
        <Toggle v-model="imageStorageForm.enabled" compact :disabled="!imageStorageCopy.ready" :aria-label="t('admin.backup.imageStorage.enabled')" />
        <p class="input-hint">{{ t('admin.backup.imageStorage.description') }}</p>
      </template>
      <template v-if="!imageStorageCopy.ready || imageStorageForm.enabled" #default>
        <SectionState v-if="!imageStorageCopy.ready" :lost="imageStorageCopy.lost" />
        <template v-else>
          <SettingRow class="ag-wide" :label="t('admin.backup.imageStorage.reuseBackupS3')">
            <Toggle v-model="imageStorageForm.reuse_backup_s3" compact :aria-label="t('admin.backup.imageStorage.reuseBackupS3')" />
          </SettingRow>
          <template v-if="!imageStorageForm.reuse_backup_s3">
            <div>
              <label :for="`${fieldId}-image-storage-form-endpoint`" class="input-label">{{ t('admin.backup.s3.endpoint') }}</label>
              <input :id="`${fieldId}-image-storage-form-endpoint`" v-model="imageStorageForm.endpoint" class="input" placeholder="https://s3.example" />
            </div>
            <div>
              <label :for="`${fieldId}-image-storage-form-region`" class="input-label">{{ t('admin.backup.s3.region') }}</label>
              <input :id="`${fieldId}-image-storage-form-region`" v-model="imageStorageForm.region" class="input" placeholder="auto" />
            </div>
          </template>
          <div>
            <label :for="`${fieldId}-image-storage-form-bucket`" class="input-label">{{ t('admin.backup.imageStorage.bucket') }}</label>
            <input :id="`${fieldId}-image-storage-form-bucket`" v-model="imageStorageForm.bucket" class="input" :placeholder="imageStorageForm.reuse_backup_s3 ? t('admin.backup.imageStorage.bucketInherited') : ''" />
          </div>
          <div>
            <label :for="`${fieldId}-image-storage-form-prefix`" class="input-label">{{ t('admin.backup.imageStorage.prefix') }}</label>
            <input :id="`${fieldId}-image-storage-form-prefix`" v-model="imageStorageForm.prefix" class="input" placeholder="images/" />
          </div>
          <template v-if="!imageStorageForm.reuse_backup_s3">
            <div>
              <label :for="`${fieldId}-image-storage-form-access-key-id`" class="input-label">{{ t('admin.backup.s3.accessKeyId') }}</label>
              <input :id="`${fieldId}-image-storage-form-access-key-id`" v-model="imageStorageForm.access_key_id" class="input" />
            </div>
            <div>
              <label :for="`${fieldId}-image-storage-form-secret-access-key`" class="input-label">{{ t('admin.backup.s3.secretAccessKey') }}</label>
              <input :id="`${fieldId}-image-storage-form-secret-access-key`" v-model="imageStorageForm.secret_access_key" type="password" class="input" :placeholder="imageStorageSecretConfigured ? t('admin.backup.s3.secretConfigured') : ''" />
            </div>
          </template>
          <div>
            <label :for="`${fieldId}-image-storage-form-public-base-url`" class="input-label">{{ t('admin.backup.imageStorage.publicBaseUrl') }}</label>
            <input :id="`${fieldId}-image-storage-form-public-base-url`" v-model="imageStorageForm.public_base_url" class="input" placeholder="https://cdn.example" :aria-describedby="`${fieldId}-public-url-hint`" />
            <p :id="`${fieldId}-public-url-hint`" class="input-hint">{{ t('admin.backup.imageStorage.publicBaseUrlPlaceholder') }}</p>
          </div>
          <div>
            <label :for="`${fieldId}-image-storage-form-presign-expiry-hours`" class="input-label">{{ t('admin.backup.imageStorage.presignExpiryHours') }}</label>
            <input :id="`${fieldId}-image-storage-form-presign-expiry-hours`" v-model.number="imageStorageForm.presign_expiry_hours" type="number" min="1" class="input" />
          </div>
          <SettingRow v-if="!imageStorageForm.reuse_backup_s3" class="ag-wide" :label="t('admin.backup.s3.forcePathStyle')">
            <Toggle v-model="imageStorageForm.force_path_style" compact :aria-label="t('admin.backup.s3.forcePathStyle')" />
          </SettingRow>
        </template>
      </template>
      <template #foot>
        <button v-if="imageStorageCopy.ready && imageStorageForm.enabled" type="button" class="btn btn-secondary" :disabled="testingImageStorage" @click="testImageStorage">
          {{ testingImageStorage ? t('common.loading') : t('admin.backup.s3.testConnection') }}
        </button>
        <SectionSave :lost="imageStorageCopy.lost" :changed="imageStorageCopy.changed" :saving="savingImageStorage" @save="saveImageStorageConfig" @retry="loadImageStorageConfig" />
      </template>
    </SetSection>

    <!-- Cloudflare R2 setup: three steps there, then what to fill in here. -->
    <BaseDialog
      :show="showR2Guide"
      :title="t('admin.backup.r2Guide.title')"
      width="wide"
      @close="showR2Guide = false"
    >
      <div class="ag-sections r2-guide">
        <div class="ag-rooms" data-stack style="--ag-rooms: 3">
          <section v-for="step in r2Steps" :key="step.number" class="r2-step">
            <TitleCard :title="`${step.number}  ${step.title}`" />
            <ol v-if="step.lines"><li v-for="line in step.lines" :key="line">{{ line }}</li></ol>
            <p v-if="step.warning" class="text-amber-700">{{ step.warning }}</p>
            <p v-if="step.note">{{ step.note }}</p>
          </section>
        </div>
        <SetSection :title="`4  ${t('admin.backup.r2Guide.step4.title')}`" bare>
          <dl class="backup-rows r2-values">
            <div v-for="row in r2ConfigRows" :key="row.field"><dt>{{ row.field }}</dt><dd><code><template v-for="(part, index) in breakAfter(row.value, '/.>')" :key="index"><wbr v-if="index" />{{ part }}</template></code></dd></div>
          </dl>
        </SetSection>
        <p class="backup-effect">{{ t('admin.backup.r2Guide.freeTier') }}</p>
      </div>
      <template #footer>
        <button type="button" class="btn btn-primary" @click="showR2Guide = false">{{ t('common.close') }}</button>
      </template>
    </BaseDialog>

    <BaseDialog
      :show="downloadPartsModalOpen"
      :title="t('admin.backup.actions.downloadParts')"
      @close="closeDownloadParts"
    >
      <div class="ag-sections">
        <ul class="backup-rows">
          <li v-for="part in downloadParts" :key="part.index" class="backup-part">
            <span>{{ t('admin.backup.actions.partLabel', { index: part.index }) }}</span>
            <span>{{ formatSize(part.size_bytes) }}</span>
            <a
              :href="part.url"
              class="ag-cell-link"
              rel="noopener"
              :aria-label="t('admin.backup.actions.download') + ' ' + t('admin.backup.actions.partLabel', { index: part.index })"
            >{{ t('admin.backup.actions.download') }}</a>
          </li>
        </ul>
        <!-- The parts are useless until they are joined in order: the two commands that do it. -->
        <SetSection :title="t('admin.backup.actions.joinParts')" bare>
          <dl class="ag-rooms backup-join" style="--ag-rooms: 1">
            <div class="ag-room"><dt>Linux / macOS</dt><dd><code>cat payload.part-* &gt; backup.sql.gz</code></dd></div>
            <div class="ag-room"><dt>Windows</dt><dd><code>copy /b payload.part-000001+payload.part-000002 backup.sql.gz</code></dd></div>
          </dl>
        </SetSection>
      </div>
      <template #footer>
        <button type="button" class="btn btn-primary" @click="closeDownloadParts">{{ t('common.close') }}</button>
      </template>
    </BaseDialog>
    <TotpStepUpDialog :controller="backupStepUp" />
    <ActionDialog v-if="pendingAction" :request="pendingAction" />
  </div>
</template>

<script setup lang="ts">
import BaseDialog from '@/components/common/BaseDialog.vue'
import DataTable from '@/components/common/DataTable.vue'
import EmptyState from '@/components/common/EmptyState.vue'
import RefreshButton from '@/components/common/RefreshButton.vue'
import RowActions from '@/components/common/RowActions.vue'
import SetSection from '@/components/common/SetSection.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import TitleCard from '@/components/common/TitleCard.vue'
import Toggle from '@/components/common/Toggle.vue'
import type { Column } from '@/components/common/types'
import { useElementSize } from '@vueuse/core'
import { useId, computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { adminAPI } from '@/api'
import { useAppStore } from '@/stores'
import type {
  BackupS3Config,
  BackupScheduleConfig,
  BackupMonthlyArchiveConfig,
  BackupRecord,
  BackupDownloadPart,
  ImageStorageConfig,
} from '@/api/admin/backup'
import { breakAfter } from '@/utils/breakText'
import { useStepUp, isStepUpBlocked, isStepUpCancelled, stepUpBlockReason } from '@/composables/useStepUp'
import TotpStepUpDialog from '@/components/auth/TotpStepUpDialog.vue'
import BackupArchiveSettings from '@/components/admin/BackupArchiveSettings.vue'
import { timeParts } from '@/components/admin/settings/timeParts'
import SectionSave from '@/components/admin/settings/SectionSave.vue'
import SectionState from '@/components/admin/settings/SectionState.vue'
import { useSavedCopy } from '@/components/admin/settings/useSavedCopy'
import ActionDialog from '@/components/common/ActionDialog.vue'
import { useActionDialog } from '@/composables/useActionDialog'
import BulkBand, { type BulkActItem } from '@/components/bulk/BulkBand.vue'
import { useBulkList } from '@/composables/useBulkList'

const fieldId = useId()

const { t } = useI18n()
const { pendingAction, confirmAction, requestText } = useActionDialog()
const recordColumns = computed<Column[]>(() => [
  { key: 'file_name', label: t('admin.backup.columns.fileName'), width: 292, mobileRole: 'title' },
  { key: 'status', label: t('admin.backup.columns.status'), width: 108, mobileRole: 'corner' },
  { key: 'size_bytes', label: t('admin.backup.columns.size'), width: 80, mobileRole: 'pair', numeric: true },
  { key: 'started_at', label: t('admin.backup.columns.startedAt'), width: 100, mobileRole: 'pair' },
  { key: 'expires_at', label: t('admin.backup.columns.expiresAt'), width: 112, mobileRole: 'pair' },
  { key: 'triggered_by', label: t('admin.backup.columns.triggeredBy'), width: 124, mobileRole: 'pair' },
  { key: 'actions', label: t('admin.backup.columns.actions'), width: 124 },
])
// Seven columns need 940px; a narrower frame (sidebar open on a small laptop) lists the records as cards.
const recordsFrame = ref<HTMLElement | null>(null)
const { width: recordsWidth } = useElementSize(recordsFrame)
const compactCards = computed(() => recordsWidth.value > 0 && recordsWidth.value < 940)
const appStore = useAppStore()
const backupStepUp = useStepUp()

// 敏感操作被 2FA 门控拦截时的统一提示。
function reportStepUpBlocked(error: unknown): boolean {
  if (!isStepUpBlocked(error)) return false
  appStore.showError(
    stepUpBlockReason(error) === 'STEP_UP_ADMIN_API_KEY_FORBIDDEN'
      ? t('stepUp.adminApiKeyForbidden')
      : t('stepUp.notEnabled')
  )
  return true
}

// S3 config
const s3Form = ref<BackupS3Config>({
  endpoint: '',
  region: 'auto',
  bucket: '',
  access_key_id: '',
  secret_access_key: '',
  prefix: 'backups/',
  force_path_style: false,
})
const s3Copy = useSavedCopy(() => s3Form.value)
const s3SecretConfigured = ref(false)
const savingS3 = ref(false)
const testingS3 = ref(false)

// Async image object storage. Shares the S3 client with backups, so the default is
// to reuse the credentials configured above and only differ by prefix.
const imageStorageForm = ref<ImageStorageConfig>({
  enabled: false,
  reuse_backup_s3: true,
  bucket: '',
  prefix: 'images/',
  public_base_url: '',
  presign_expiry_hours: 24,
  max_download_bytes: 33554432,
  endpoint: '',
  region: 'auto',
  access_key_id: '',
  secret_access_key: '',
  force_path_style: false,
})
const imageStorageCopy = useSavedCopy(() => imageStorageForm.value)
const imageStorageSecretConfigured = ref(false)
const savingImageStorage = ref(false)
const testingImageStorage = ref(false)

// Schedule config
const scheduleForm = ref<BackupScheduleConfig>({
  enabled: false,
  cron_expr: '0 2 * * *',
  retain_days: 14,
  retain_count: 10,
})
const savingSchedule = ref(false)
const archiveForm = ref<BackupMonthlyArchiveConfig>({ enabled: false, days: [1], include_month_end: false, retain_count: 0 })
// Disabling hides the archive parameters, so a save while disabled keeps the
// persisted parameters and only turns the rule off.
const savedArchive = ref<BackupMonthlyArchiveConfig>(cloneArchive(archiveForm.value))
const archivePayload = computed<BackupMonthlyArchiveConfig>(() =>
  archiveForm.value.enabled ? cloneArchive(archiveForm.value) : { ...cloneArchive(savedArchive.value), enabled: false },
)
const scheduleCopy = useSavedCopy(() => ({ ...scheduleForm.value, monthly_archive: archivePayload.value }))
function cloneArchive(config: BackupMonthlyArchiveConfig): BackupMonthlyArchiveConfig {
  return { ...config, days: [...config.days] }
}
const scheduleValidationError = computed(() => {
  const counts = [scheduleForm.value.retain_days, scheduleForm.value.retain_count]
  if (archiveForm.value.enabled) counts.push(archiveForm.value.retain_count)
  if (!counts.every(value => Number.isSafeInteger(value) && value >= 0)) {
    return t('admin.backup.archive.invalidRetention')
  }
  if (archiveForm.value.enabled && !archiveForm.value.days.length && !archiveForm.value.include_month_end) {
    return t('admin.backup.archive.selectDates')
  }
  return ''
})
// A Chinese full stop carries its own space.
const sentences = (...parts: string[]) => parts.join(parts[0]?.endsWith('。') ? '' : ' ')
const retentionPreview = computed(() => {
  if (scheduleValidationError.value) return scheduleValidationError.value
  const { retain_days: days, retain_count: count } = scheduleForm.value
  const ordinary = days > 0 && count > 0
    ? t('admin.backup.schedule.previewBoth', { days, count })
    : days > 0 ? t('admin.backup.schedule.previewDays', { days })
      : count > 0 ? t('admin.backup.schedule.previewCount', { count }) : t('admin.backup.schedule.previewUnlimited')
  if (!archiveForm.value.enabled) return savedArchive.value.enabled ? sentences(ordinary, t('admin.backup.archive.disabledHint')) : ordinary
  const dates = [
    ...[...archiveForm.value.days].sort((a, b) => a - b).map(day => t('admin.backup.archive.day', { day })),
    ...(archiveForm.value.include_month_end ? [t('admin.backup.archive.monthEnd')] : []),
  ].join(t('admin.backup.archive.listSeparator'))
  const retention = archiveForm.value.retain_count === 0 ? t('admin.backup.archive.forever') : t('admin.backup.archive.retainLatest', { count: archiveForm.value.retain_count })
  return sentences(ordinary, t('admin.backup.archive.preview', { dates, retention }))
})

// Backups
const backups = ref<BackupRecord[]>([])
const allBackupsShown = ref(false)
// The newest, and whatever is being written or restored right now, are enough to see that it runs. The rest is folded
// away, and says so when one of them failed.
const isListed = (record: BackupRecord, index: number) => index < 6 || record.status === 'running' || record.restore_status === 'running'
const visibleBackups = computed(() => allBackupsShown.value || backups.value.length <= 8 ? backups.value : backups.value.filter(isListed))
const foldedFailures = computed(() => backups.value.filter((record) => record.status === 'failed' && !visibleBackups.value.includes(record)).length)
const loadingBackups = ref(false)
const backupsFailed = ref(false)
const creatingBackup = ref(false)
const restoringId = ref('')
const manualExpireDays = ref(14)
const downloadParts = ref<BackupDownloadPart[]>([])
const downloadPartsModalOpen = ref(false)

// Polling
const pollingTimer = ref<ReturnType<typeof setInterval> | null>(null)
const restoringPollingTimer = ref<ReturnType<typeof setInterval> | null>(null)
const MAX_POLL_COUNT = 900
let disposed = false

function updateRecordInList(updated: BackupRecord) {
  const idx = backups.value.findIndex(r => r.id === updated.id)
  if (idx >= 0) {
    backups.value[idx] = updated
  }
}

function startPolling(backupId: string) {
  if (disposed) return
  stopPolling()
  let count = 0
  pollingTimer.value = setInterval(async () => {
    if (count++ >= MAX_POLL_COUNT) {
      stopPolling()
      creatingBackup.value = false
      appStore.showWarning(t('admin.backup.operations.backupRunning'))
      return
    }
    try {
      const record = await adminAPI.backup.getBackup(backupId)
      updateRecordInList(record)
      if (record.status === 'completed' || record.status === 'failed') {
        stopPolling()
        creatingBackup.value = false
        if (record.status === 'completed') {
          appStore.showSuccess(t('admin.backup.operations.backupCreated'))
        } else {
          appStore.showError(record.error_message || t('admin.backup.operations.backupFailed'))
        }
        await loadBackups()
      }
    } catch {
      // 轮询失败时不中断
    }
  }, 2000)
}

function stopPolling() {
  if (pollingTimer.value) {
    clearInterval(pollingTimer.value)
    pollingTimer.value = null
  }
}

function startRestorePolling(backupId: string) {
  if (disposed) return
  stopRestorePolling()
  let count = 0
  restoringPollingTimer.value = setInterval(async () => {
    if (count++ >= MAX_POLL_COUNT) {
      stopRestorePolling()
      restoringId.value = ''
      appStore.showWarning(t('admin.backup.operations.restoreRunning'))
      return
    }
    try {
      const record = await adminAPI.backup.getBackup(backupId)
      updateRecordInList(record)
      if (record.restore_status === 'completed' || record.restore_status === 'failed') {
        stopRestorePolling()
        restoringId.value = ''
        if (record.restore_status === 'completed') {
          appStore.showSuccess(t('admin.backup.actions.restoreSuccess'))
        } else {
          appStore.showError(record.restore_error || t('admin.backup.operations.restoreFailed'))
        }
        await loadBackups()
      }
    } catch {
      // 轮询失败时不中断
    }
  }, 2000)
}

function stopRestorePolling() {
  if (restoringPollingTimer.value) {
    clearInterval(restoringPollingTimer.value)
    restoringPollingTimer.value = null
  }
}

function handleVisibilityChange() {
  if (document.hidden) {
    stopPolling()
    stopRestorePolling()
  } else {
    // 标签页恢复时刷新列表，检查是否仍有活跃操作
    loadBackups().then(() => {
      const running = backups.value.find(r => r.status === 'running')
      if (running) {
        creatingBackup.value = true
        startPolling(running.id)
      }
      const restoring = backups.value.find(r => r.restore_status === 'running')
      if (restoring) {
        restoringId.value = restoring.id
        startRestorePolling(restoring.id)
      }
    })
  }
}

// R2 guide
const showR2Guide = ref(false)
const r2Steps = computed(() => [
  { number: 1, title: t('admin.backup.r2Guide.step1.title'), lines: [t('admin.backup.r2Guide.step1.line1'), t('admin.backup.r2Guide.step1.line2'), t('admin.backup.r2Guide.step1.line3')] },
  { number: 2, title: t('admin.backup.r2Guide.step2.title'), lines: [t('admin.backup.r2Guide.step2.line1'), t('admin.backup.r2Guide.step2.line2'), t('admin.backup.r2Guide.step2.line3'), t('admin.backup.r2Guide.step2.line4')], warning: t('admin.backup.r2Guide.step2.warning') },
  { number: 3, title: t('admin.backup.r2Guide.step3.title'), note: t('admin.backup.r2Guide.step3.desc') },
])
const r2ConfigRows = computed(() => [
  { field: t('admin.backup.s3.endpoint'), value: 'https://<account_id>.r2.cloudflarestorage.com' },
  { field: t('admin.backup.s3.region'), value: 'auto' },
  { field: t('admin.backup.s3.bucket'), value: t('admin.backup.r2Guide.step4.bucketValue') },
  { field: t('admin.backup.s3.prefix'), value: 'backups/' },
  { field: 'Access Key ID', value: t('admin.backup.r2Guide.step4.fromStep2') },
  { field: 'Secret Access Key', value: t('admin.backup.r2Guide.step4.fromStep2') },
  { field: t('admin.backup.s3.forcePathStyle'), value: t('admin.backup.r2Guide.step4.unchecked') },
])

async function loadS3Config() {
  s3Copy.wait()
  try {
    const cfg = await adminAPI.backup.getS3Config()
    s3Form.value = {
      endpoint: cfg.endpoint || '',
      region: cfg.region || 'auto',
      bucket: cfg.bucket || '',
      access_key_id: cfg.access_key_id || '',
      secret_access_key: '',
      prefix: cfg.prefix || 'backups/',
      force_path_style: cfg.force_path_style,
    }
    s3SecretConfigured.value = Boolean(cfg.access_key_id)
    s3Copy.keep()
  } catch (error) {
    s3Copy.lose()
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  }
}

async function saveS3Config() {
  savingS3.value = true
  try {
    await backupStepUp.run(() => adminAPI.backup.updateS3Config(s3Form.value))
    appStore.showSuccess(t('admin.backup.s3.saved'))
    await loadS3Config()
  } catch (error) {
    if (isStepUpCancelled(error)) {
      savingS3.value = false
      return
    }
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  } finally {
    savingS3.value = false
  }
}

async function loadImageStorageConfig() {
  imageStorageCopy.wait()
  try {
    const { config, secret_configured } = await adminAPI.backup.getImageStorageConfig()
    imageStorageForm.value = {
      ...config,
      prefix: config.prefix || 'images/',
      region: config.region || 'auto',
      secret_access_key: '',
    }
    imageStorageSecretConfigured.value = secret_configured
    imageStorageCopy.keep()
  } catch (error) {
    imageStorageCopy.lose()
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  }
}

async function saveImageStorageConfig() {
  savingImageStorage.value = true
  try {
    await backupStepUp.run(() => adminAPI.backup.updateImageStorageConfig(imageStorageForm.value))
    appStore.showSuccess(t('admin.backup.imageStorage.saved'))
    await loadImageStorageConfig()
  } catch (error) {
    if (isStepUpCancelled(error)) {
      savingImageStorage.value = false
      return
    }
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  } finally {
    savingImageStorage.value = false
  }
}

async function testImageStorage() {
  testingImageStorage.value = true
  try {
    const result = await adminAPI.backup.testImageStorageConnection(imageStorageForm.value)
    if (result.ok) {
      appStore.showSuccess(result.message || t('admin.backup.s3.testSuccess'))
    } else {
      appStore.showError(result.message || t('admin.backup.s3.testFailed'))
    }
  } catch (error) {
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  } finally {
    testingImageStorage.value = false
  }
}

async function testS3() {
  testingS3.value = true
  try {
    const result = await adminAPI.backup.testS3Connection(s3Form.value)
    if (result.ok) {
      appStore.showSuccess(result.message || t('admin.backup.s3.testSuccess'))
    } else {
      appStore.showError(result.message || t('admin.backup.s3.testFailed'))
    }
  } catch (error) {
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  } finally {
    testingS3.value = false
  }
}

async function loadSchedule() {
  scheduleCopy.wait()
  try {
    const cfg = await adminAPI.backup.getSchedule()
    scheduleForm.value = {
      enabled: cfg.enabled,
      cron_expr: cfg.cron_expr || '0 2 * * *',
      retain_days: cfg.retain_days ?? 14,
      retain_count: cfg.retain_count ?? 10,
    }
    archiveForm.value = {
      enabled: cfg.monthly_archive?.enabled ?? false,
      days: cfg.monthly_archive?.days ?? [1],
      include_month_end: cfg.monthly_archive?.include_month_end ?? false,
      retain_count: cfg.monthly_archive?.retain_count ?? 0,
    }
    savedArchive.value = cloneArchive(archiveForm.value)
    scheduleCopy.keep()
  } catch (error) {
    scheduleCopy.lose()
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  }
}

async function saveSchedule() {
  if (scheduleValidationError.value) return
  savingSchedule.value = true
  try {
    const archive = archivePayload.value
    await adminAPI.backup.updateSchedule({ ...scheduleForm.value, monthly_archive: archive })
    savedArchive.value = cloneArchive(archive)
    scheduleCopy.keep()
    appStore.showSuccess(t('admin.backup.schedule.saved'))
  } catch (error) {
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  } finally {
    savingSchedule.value = false
  }
}

async function loadBackups() {
  loadingBackups.value = true
  try {
    const result = await adminAPI.backup.listBackups()
    backups.value = result.items || []
    backupsFailed.value = false
  } catch (error) {
    backupsFailed.value = true
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  } finally {
    loadingBackups.value = false
  }
}

async function createBackup() {
  creatingBackup.value = true
  try {
    const record = await backupStepUp.run(() => adminAPI.backup.createBackup({ expire_days: manualExpireDays.value }))
    // 插入到列表顶部
    backups.value.unshift(record)
    startPolling(record.id)
  } catch (error: any) {
    if (isStepUpCancelled(error)) {
      creatingBackup.value = false
      return
    }
    if (reportStepUpBlocked(error)) {
      creatingBackup.value = false
      return
    }
    if (error?.response?.status === 409) {
      appStore.showWarning(t('admin.backup.operations.alreadyInProgress'))
    } else {
      appStore.showError(error?.message || t('errors.networkError'))
    }
    creatingBackup.value = false
  }
}

async function downloadBackup(id: string) {
  try {
    const result = await backupStepUp.run(() => adminAPI.backup.getDownloadURL(id))
    if (result.parts && result.parts.length > 0) {
      downloadParts.value = result.parts
      downloadPartsModalOpen.value = true
      return
    }
    if (!result.url) {
      throw new Error(t('admin.backup.actions.downloadFailed'))
    }
    // 预签名 URL 带 attachment disposition，同页 anchor 导航直接触发下载；
    // 不用 window.open：step-up 弹窗 await 会耗尽瞬态用户激活，新标签页会被浏览器拦截。
    const link = document.createElement('a')
    link.href = result.url
    link.rel = 'noopener'
    link.click()
  } catch (error) {
    if (isStepUpCancelled(error)) return
    if (reportStepUpBlocked(error)) return
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  }
}

function closeDownloadParts() {
  downloadPartsModalOpen.value = false
  downloadParts.value = []
}

async function restoreBackup(id: string) {
  const backup = backups.value.find(record => record.id === id)
  if (!backup || backup.status !== 'completed' || restoringId.value === id) return
  const options = {
    title: t('admin.backup.actions.restore'),
    message: t('admin.backup.actions.restoreConfirm'),
    subject: backup.file_name || id,
    danger: true
  }
  if (!await confirmAction({ ...options, confirmText: t('common.next') })) return
  const password = await requestText(
    { ...options, confirmText: options.title },
    { type: 'password', label: t('admin.backup.actions.restorePasswordPrompt'), required: true }
  )
  if (!password) return
  restoringId.value = id
  try {
    const record = await backupStepUp.run(() => adminAPI.backup.restoreBackup(id, password))
    updateRecordInList(record)
    startRestorePolling(id)
  } catch (error: any) {
    restoringId.value = ''
    if (isStepUpCancelled(error)) return
    if (reportStepUpBlocked(error)) return
    // apiClient 拦截器把 HTTP 错误归一化为顶层 { status } 平面对象（无 response 字段）
    if (error?.status === 409 || error?.response?.status === 409) {
      appStore.showWarning(t('admin.backup.operations.restoreRunning'))
    } else {
      appStore.showError(error?.message || t('errors.networkError'))
    }
  }
}

const bulk = useBulkList<BackupRecord, string>({
  rows: visibleBackups,
  getId: (record) => record.id,
  getName: (record) => record.file_name || record.id,
  reload: () => loadBackups(),
  dropMissing: true
})
const bulkActs = computed<BulkActItem[]>(() => {
  const finished = bulk.rows.filter((record) => record.status !== 'running')
  const archived = finished.some((record) => record.monthly_archive)
  return [{
    key: 'delete',
    label: t('common.delete'),
    danger: true,
    count: finished.length,
    onSelect: () => void bulk.act(
      { verb: t('common.delete'), title: t('common.delete'), message: t(archived ? 'bulk.backups.deleteArchived' : 'bulk.backups.delete'), rows: finished, danger: true },
      (record) => adminAPI.backup.deleteBackup(record.id, Boolean(record.monthly_archive))
    )
  }]
})

async function removeBackup(id: string) {
  const backup = backups.value.find(record => record.id === id)
  if (!backup || backup.status === 'running') return
  const archived = !!backup.monthly_archive
  if (!await confirmAction({
    title: t('common.delete'),
    message: t(archived ? 'admin.backup.archive.deleteConfirm' : 'admin.backup.actions.deleteConfirm'),
    subject: backup.file_name || id,
    confirmText: t('common.delete'),
    danger: true
  })) return
  try {
    await adminAPI.backup.deleteBackup(id, archived)
    appStore.showSuccess(t('admin.backup.actions.deleted'))
    await loadBackups()
  } catch (error) {
    appStore.showError((error as { message?: string })?.message || t('errors.networkError'))
  }
}

function statusClass(status: string): string {
  return status === 'completed' ? 'badge-success' : status === 'failed' ? 'badge-danger' : 'badge-gray'
}

function formatSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`
  return `${(bytes / 1024 ** 3).toFixed(1)} GB`
}

onMounted(async () => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  await Promise.all([loadS3Config(), loadImageStorageConfig(), loadSchedule(), loadBackups()])

  // 如果有正在 running 的备份，恢复轮询
  const runningBackup = backups.value.find(r => r.status === 'running')
  if (runningBackup) {
    creatingBackup.value = true
    startPolling(runningBackup.id)
  }
  const restoringBackup = backups.value.find(r => r.restore_status === 'running')
  if (restoringBackup) {
    restoringId.value = restoringBackup.id
    startRestorePolling(restoringBackup.id)
  }
})

onBeforeUnmount(() => {
  disposed = true
  stopPolling()
  stopRestorePolling()
  document.removeEventListener('visibilitychange', handleVisibilityChange)
})
</script>

<style scoped>
.backup-make { padding-block: var(--ag-space-05); }
/* The days field: its name and its figure inside one frame, like a fixed beginning and what follows it. */
.backup-expiry { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; height: var(--ag-control); border: var(--ag-line) solid var(--ag-rule); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); }
:root body .backup-expiry > span:not(#ag) { padding-inline-start: var(--ag-pad-x); white-space: nowrap; color: color-mix(in srgb, var(--ag-ink) var(--ag-ink-3-share), transparent) !important; }
:root body .backup-expiry > .input:not(#ag):not(#ag) { min-height: 0; height: 100%; border: 0 !important; background: transparent !important; outline: 0 !important; }
.backup-expiry:hover:not(:focus-within) { background: var(--ag-hover); }
.backup-expiry:focus-within { outline: var(--ag-focus) solid var(--ag-ink); outline-offset: calc(-1 * var(--ag-focus)); }
/* Beside the button a phone has no room for the name and the figure. */
@media (max-width: 767px) { :root body .backup-make.backup-make:not(#ag) { grid-template-columns: minmax(0, 1fr); } }
:root body .backup-records:not(#ag) :deep(td .backup-keep:not(#ag):not(#ag)) { display: block; overflow-wrap: normal; word-break: keep-all; text-wrap: balance; }
:root body .backup-effect:not(#ag) { margin: 0; padding: var(--ag-space-04) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); text-align: center; text-wrap: balance; }
/* Balanced lines must not cut a Chinese word. */
@media (min-width: 768px) { :root:lang(zh) body .backup-effect:not(#ag) { word-break: keep-all; overflow-wrap: anywhere; } }
:root body .backup-effect[data-tone='crit']:not(#ag) { color: var(--ag-crit-ink) !important; }
:root body .backup-rows:not(#ag) { margin: 0; padding: 0; }
:root body .backup-rows > * + *:not(#ag) { border-top: 1px solid color-mix(in srgb, var(--ag-ink) var(--ag-rule-soft-share), transparent) !important; }
:root body .backup-part:not(#ag) { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); align-items: center; min-height: var(--ag-band); padding: 0 var(--ag-pad-room); }
.backup-part > :nth-child(2) { text-align: center; }
.backup-part > :last-child { justify-self: end; }
.r2-step { background: var(--ag-paper); }
:root body .r2-step > .ag-title-card:not(#ag) { grid-template-columns: minmax(0, 1fr); border-bottom: 1px solid var(--ag-wall) !important; }
.r2-step :deep(.ag-title-side) { display: none; }
:root body .r2-step > :is(ol, p):not(#ag) { margin: var(--ag-space-05) var(--ag-pad-room); font-size: var(--ag-type-reading); line-height: var(--ag-lead-reading); overflow-wrap: anywhere; }
:root body .r2-step > ol:not(#ag) { padding: 0; list-style: none; counter-reset: line; }
.r2-step li { display: grid; grid-template-columns: 24px minmax(0, 1fr); counter-increment: line; }
.r2-step li::before { content: counter(line) '.'; }
.r2-step li + li { margin-top: var(--ag-space-03); }
:root body .r2-values > div:not(#ag) { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; column-gap: var(--ag-space-05); min-height: var(--ag-control); padding: var(--ag-space-03) var(--ag-pad-room); }
:root body .r2-values dd:not(#ag) { margin: 0; text-align: right; overflow-wrap: anywhere; }
/* The address takes a row; the six short values stand in pairs, so the guide fits the window. */
@media (min-width: 768px) {
  .r2-values { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .r2-values > div:first-child { grid-column: 1 / -1; }
  :root body .r2-values > div:nth-child(even):not(#ag) { border-right: var(--ag-line) solid var(--ag-wall) !important; }
}
:root body .backup-join:not(#ag) { margin: 0; }
:root body .backup-join dt:not(#ag) { font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); color: color-mix(in srgb, currentColor var(--ag-ink-2-share), transparent) !important; }
:root body .backup-join dd:not(#ag) { margin: var(--ag-space-02) 0 0; font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); overflow-wrap: anywhere; }
</style>
