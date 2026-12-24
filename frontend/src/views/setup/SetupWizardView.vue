<template>
  <AuthLayout :title="t('setup.title')" :log="false" class="ag-setup">
    <div class="ag-auth-step">
      <div class="ag-auth-step ag-auth-stage">
        <!-- The way through: a bar stands on every step reached, the present one is open to the room below. -->
        <ol class="ag-rooms ag-setup-steps" :style="{ '--ag-rooms': steps.length }">
          <li
            v-for="(step, index) in steps"
            :key="step.id"
            :data-reached="currentStep >= index || undefined"
            :aria-current="currentStep === index ? 'step' : undefined"
          >
            {{ step.title }}
          </li>
        </ol>

        <!-- Installed: the service restarts and the page goes on by itself. -->
        <div v-if="installSuccess" class="ag-auth-body ag-auth-say" role="status">
          <Icon v-if="!serviceReady" name="loading" size="xl" class="animate-spin" aria-hidden="true" />
          <p><strong>{{ t('setup.status.completed') }}</strong></p>
          <p>{{ serviceReady ? t('setup.status.redirecting') : t('setup.status.restarting') }}</p>
        </div>

        <template v-else>
          <h2 class="sr-only">{{ steps[currentStep]?.title }}</h2>

          <!-- Step 1: Database -->
          <div v-if="currentStep === 0" class="ag-form ag-auth-body ag-auth-two">
            <div>
              <label :for="`${fieldId}-form-data-database-host`" class="input-label">{{ t('setup.database.host') }}</label>
              <input
                :id="`${fieldId}-form-data-database-host`"
                v-model="formData.database.host"
                type="text"
                class="input"
                placeholder="localhost"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-database-port`" class="input-label">{{ t('setup.database.port') }}</label>
              <input
                :id="`${fieldId}-form-data-database-port`"
                v-model.number="formData.database.port"
                type="number"
                class="input"
                placeholder="5432"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-database-user`" class="input-label">{{ t('setup.database.username') }}</label>
              <input
                :id="`${fieldId}-form-data-database-user`"
                v-model="formData.database.user"
                type="text"
                class="input"
                placeholder="postgres"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-database-password`" class="input-label">{{ t('setup.database.password') }}</label>
              <input
                :id="`${fieldId}-form-data-database-password`"
                v-model="formData.database.password"
                type="password"
                class="input"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-database-dbname`" class="input-label">{{ t('setup.database.databaseName') }}</label>
              <input
                :id="`${fieldId}-form-data-database-dbname`"
                v-model="formData.database.dbname"
                type="text"
                class="input"
                placeholder="sub2api"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-database-sslmode`" class="input-label">{{ t('setup.database.sslMode') }}</label>
              <Select
                :id="`${fieldId}-form-data-database-sslmode`"
                v-model="formData.database.sslmode"
                :options="[
                  { value: 'disable', label: t('setup.database.ssl.disable') },
                  { value: 'require', label: t('setup.database.ssl.require') },
                  { value: 'verify-ca', label: t('setup.database.ssl.verifyCa') },
                  { value: 'verify-full', label: t('setup.database.ssl.verifyFull') }
                ]"
              />
            </div>
          </div>

          <!-- Step 2: Redis -->
          <div v-else-if="currentStep === 1" class="ag-form ag-auth-body ag-auth-two">
            <div>
              <label :for="`${fieldId}-form-data-redis-host`" class="input-label">{{ t('setup.redis.host') }}</label>
              <input
                :id="`${fieldId}-form-data-redis-host`"
                v-model="formData.redis.host"
                type="text"
                class="input"
                placeholder="localhost"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-redis-port`" class="input-label">{{ t('setup.redis.port') }}</label>
              <input
                :id="`${fieldId}-form-data-redis-port`"
                v-model.number="formData.redis.port"
                type="number"
                class="input"
                placeholder="6379"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-redis-username`" class="input-label ag-auth-label">{{ t('setup.redis.username') }} <span>{{ t('common.optional') }}</span></label>
              <input
                :id="`${fieldId}-form-data-redis-username`"
                v-model="formData.redis.username"
                type="text"
                class="input"
                :placeholder="t('setup.redis.usernamePlaceholder')"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-redis-password`" class="input-label ag-auth-label">{{ t('setup.redis.password') }} <span>{{ t('common.optional') }}</span></label>
              <input
                :id="`${fieldId}-form-data-redis-password`"
                v-model="formData.redis.password"
                type="password"
                class="input"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-redis-db`" class="input-label">{{ t('setup.redis.database') }}</label>
              <input
                :id="`${fieldId}-form-data-redis-db`"
                v-model.number="formData.redis.db"
                type="number"
                class="input"
                placeholder="0"
              />
            </div>
            <SettingRow class="ag-setup-switch" :label="t('setup.redis.enableTls')" :hint="t('setup.redis.enableTlsHint')">
              <Toggle v-model="formData.redis.enable_tls" compact :aria-label="t('setup.redis.enableTls')" />
            </SettingRow>
          </div>

          <!-- Step 3: Admin -->
          <div v-else-if="currentStep === 2" class="ag-form ag-auth-body">
            <div>
              <label :for="`${fieldId}-form-data-admin-email`" class="input-label">{{ t('setup.admin.email') }}</label>
              <input
                :id="`${fieldId}-form-data-admin-email`"
                v-model="formData.admin.email"
                type="email"
                class="input"
                placeholder="admin@example.com"
              />
            </div>
            <div>
              <label :for="`${fieldId}-form-data-admin-password`" class="input-label">{{ t('setup.admin.password') }}</label>
              <input
                :id="`${fieldId}-form-data-admin-password`"
                v-model="formData.admin.password"
                type="password"
                class="input"
                :aria-describedby="`${fieldId}-password-rule`"
              />
              <p :id="`${fieldId}-password-rule`" class="ag-auth-aside">{{ t('setup.admin.passwordPlaceholder') }}</p>
            </div>
            <div>
              <label :for="`${fieldId}-confirm-password`" class="input-label">{{ t('setup.admin.confirmPassword') }}</label>
              <input
                :id="`${fieldId}-confirm-password`"
                v-model="confirmPassword"
                type="password"
                class="input"
                :class="{ 'input-error': passwordsDiffer }"
                :aria-invalid="passwordsDiffer || undefined"
                :aria-describedby="passwordsDiffer ? `${fieldId}-confirm-error` : undefined"
              />
              <!-- It comes and goes while the reader types: it hangs in the air under the last field and moves nothing. -->
              <div v-if="passwordsDiffer" role="alert" class="ag-setup-differs"><p :id="`${fieldId}-confirm-error`" class="input-error-text">{{ t('setup.admin.passwordMismatch') }}</p></div>
            </div>
          </div>

          <!-- Step 4: Complete -->
          <dl v-else class="ag-figures ag-rooms ag-auth-body ag-setup-summary" :style="{ '--ag-rooms': 1 }">
            <div>
              <dt>{{ t('setup.ready.database') }}</dt>
              <dd>{{ formData.database.user }}@{{ formData.database.host }}:{{ formData.database.port }}/{{ formData.database.dbname }}</dd>
            </div>
            <div>
              <dt>{{ t('setup.ready.redis') }}</dt>
              <dd>{{ formData.redis.host }}:{{ formData.redis.port }}</dd>
            </div>
            <div>
              <dt>{{ t('setup.ready.adminEmail') }}</dt>
              <dd>{{ formData.admin.email }}</dd>
            </div>
          </dl>
        </template>
      </div>

      <div v-if="!installSuccess || errorMessage" class="ag-auth-keep">
        <!-- The ink stands on the button that comes next: the test until it has passed, then the way on. Each step has its own
             floor, so the keyboard goes to the first field of the next step and not to a button that is off there. -->
        <div v-if="!installSuccess" :key="currentStep" class="ag-floor" data-bleed>
          <button v-if="currentStep > 0" type="button" class="btn btn-secondary" @click="previousStep">{{ t('common.back') }}</button>
          <button
            v-if="currentStep === 0"
            type="button"
            :disabled="testingDb"
            :class="['btn', dbConnected ? 'btn-secondary' : 'btn-primary']"
            @click="testDatabaseConnection"
          >
            <Icon v-if="testingDb" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ testingDb ? t('setup.status.testing') : dbConnected ? t('setup.status.success') : t('setup.status.testConnection') }}
          </button>
          <button
            v-if="currentStep === 1"
            type="button"
            :disabled="testingRedis"
            :class="['btn', redisConnected ? 'btn-secondary' : 'btn-primary']"
            @click="testRedisConnection"
          >
            <Icon v-if="testingRedis" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ testingRedis ? t('setup.status.testing') : redisConnected ? t('setup.status.success') : t('setup.status.testConnection') }}
          </button>
          <button v-if="currentStep < 3" type="button" :disabled="!canProceed" class="btn btn-primary" @click="nextStep">{{ t('common.next') }}</button>
          <button v-else type="button" :disabled="installing" class="btn btn-primary" @click="performInstall">
            <Icon v-if="installing" name="loading" size="sm" class="animate-spin" aria-hidden="true" />
            {{ installing ? t('setup.status.installing') : t('setup.status.completeInstallation') }}
          </button>
        </div>
        <!-- Under the floor, so the button that was pressed does not move. -->
        <p v-if="errorMessage" class="ag-auth-error" role="alert">{{ errorMessage }}</p>
      </div>
    </div>
  </AuthLayout>
</template>

<script setup lang="ts">
import { useId, ref, reactive, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { testDatabase, testRedis, install, type InstallRequest } from '@/api/setup'
import { buildGatewayUrl } from '@/api/client'
import { AuthLayout } from '@/components/layout'
import Select from '@/components/common/Select.vue'
import SettingRow from '@/components/common/SettingRow.vue'
import Toggle from '@/components/common/Toggle.vue'
import Icon from '@/components/icons/Icon.vue'

const fieldId = useId()

const { t } = useI18n()

const steps = computed(() => [
  { id: 'database', title: t('setup.ready.database') },
  { id: 'redis', title: t('setup.ready.redis') },
  { id: 'admin', title: t('setup.admin.title') },
  { id: 'complete', title: t('setup.ready.title') }
])

const currentStep = ref(0)
const errorMessage = ref('')
const installSuccess = ref(false)

// Connection test states
const testingDb = ref(false)
const testingRedis = ref(false)
const dbConnected = ref(false)
const redisConnected = ref(false)
const installing = ref(false)
const confirmPassword = ref('')
const serviceReady = ref(false)
const passwordsDiffer = computed(() => Boolean(confirmPassword.value) && formData.admin.password !== confirmPassword.value)

// Default server port
const getCurrentPort = (): number => {
  const port = window.location.port
  if (port) {
    return parseInt(port, 10)
  }

  return window.location.protocol === 'https:' ? 443 : 80
}

const formData = reactive<InstallRequest>({
  database: {
    host: 'localhost',
    port: 5432,
    user: 'postgres',
    password: '',
    dbname: 'sub2api',
    sslmode: 'disable'
  },
  redis: {
    host: 'localhost',
    port: 6379,
    username: '',
    password: '',
    db: 0,
    enable_tls: false
  },
  admin: {
    email: '',
    password: ''
  },
  server: {
    host: '0.0.0.0',
    port: getCurrentPort(), // Use current port from browser
    mode: 'release'
  }
})

const canProceed = computed(() => {
  switch (currentStep.value) {
    case 0:
      return dbConnected.value
    case 1:
      return redisConnected.value
    case 2:
      return (
        formData.admin.email &&
        formData.admin.password.length >= 8 &&
        formData.admin.password === confirmPassword.value
      )
    default:
      return true
  }
})

async function testDatabaseConnection() {
  testingDb.value = true
  errorMessage.value = ''
  dbConnected.value = false

  try {
    await testDatabase(formData.database)
    dbConnected.value = true
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string; message?: string } }; message?: string }
    errorMessage.value =
      err.response?.data?.detail || err.response?.data?.message || err.message || 'Connection failed'
  } finally {
    testingDb.value = false
  }
}

async function testRedisConnection() {
  testingRedis.value = true
  errorMessage.value = ''
  redisConnected.value = false

  try {
    await testRedis(formData.redis)
    redisConnected.value = true
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string; message?: string } }; message?: string }
    errorMessage.value =
      err.response?.data?.detail || err.response?.data?.message || err.message || 'Connection failed'
  } finally {
    testingRedis.value = false
  }
}

function nextStep() {
  if (canProceed.value) {
    errorMessage.value = ''
    currentStep.value++
  }
}

/** What a step could not do is no news on the step before it. */
function previousStep() {
  errorMessage.value = ''
  currentStep.value--
}

async function performInstall() {
  installing.value = true
  errorMessage.value = ''

  try {
    await install(formData)
    installSuccess.value = true
    // Start polling for service restart
    waitForServiceRestart()
  } catch (error: unknown) {
    const err = error as { response?: { data?: { detail?: string; message?: string } }; message?: string }
    errorMessage.value =
      err.response?.data?.detail || err.response?.data?.message || err.message || 'Installation failed'
  } finally {
    installing.value = false
  }
}

// Wait for service to restart and become available
async function waitForServiceRestart() {
  const maxAttempts = 60 // Increase to 60 attempts, ~60 seconds max
  const interval = 1000 // 1 second between attempts

  // Wait a moment for the service to start restarting
  await new Promise((resolve) => setTimeout(resolve, 3000))

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      // Use setup status endpoint as it tells us the real mode
      // Service might return 404 or connection refused while restarting
      const response = await fetch(buildGatewayUrl('/setup/status'), {
        method: 'GET',
        cache: 'no-store'
      })

      if (response.ok) {
        const data = await response.json()
        // If needs_setup is false, service has restarted in normal mode
        if (data.data && !data.data.needs_setup) {
          serviceReady.value = true
          // Redirect to login page after a short delay
          setTimeout(() => {
            window.location.href = '/login'
          }, 1500)
          return
        }
      }
    } catch {
      // Service not ready or network error during restart, continue polling
    }

    await new Promise((resolve) => setTimeout(resolve, interval))
  }

  // If we reach here, service didn't restart in time
  // Show a message to refresh manually
  errorMessage.value = t('setup.status.timeout')
}
</script>

<style scoped>
/* Three fields high in every step, in pairs or one under the other: the frame and its floor do not move. */
.ag-setup { --ag-auth-height: 465px; }
.ag-setup-steps { margin: 0; padding: 0; list-style: none; }
.ag-setup-steps > li { position: relative; display: grid; place-items: center; min-height: var(--ag-band); padding: var(--ag-space-02) var(--ag-space-03); font-size: var(--ag-type-body); line-height: var(--ag-lead-body); text-align: center; text-wrap: balance; }
.ag-setup-steps > li[data-reached]::before { content: ''; position: absolute; inset: 0 0 auto; height: var(--ag-line-selected); background: var(--ag-ink); }
.ag-setup-steps > li[aria-current] { font-weight: 600; }
.ag-setup-steps > li[aria-current]::after { content: ''; position: absolute; inset: auto 0 -1px; height: 1px; background: var(--ag-paper); }
/* The switch stands on the line of the field beside it. */
.ag-setup-switch { align-self: end; }
.ag-setup-differs { position: absolute; inset-inline: 0; }
:has(> .ag-setup-differs) { position: relative; }
:root body .ag-setup-summary dd:not(#ag) { font-size: var(--ag-type-body); line-height: var(--ag-lead-body); overflow-wrap: anywhere; }
@media (max-width: 767px) {
  /* The second step has three buttons, two rows of them. */
  .ag-setup { --ag-auth-height: 766px; }
  :root body .ag-setup { --ag-auth-span: 949px; }
  /* A quarter of a phone holds the longest name of a step on one line at the caption's size. */
  :root body .ag-setup-steps > li:not(#ag) { padding-inline: var(--ag-space-02); font-size: var(--ag-type-caption); line-height: var(--ag-lead-caption); }
}
</style>
