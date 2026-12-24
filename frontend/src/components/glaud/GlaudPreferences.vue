<template>
  <details class="glaud-fold">
    <summary>{{ t('glaud.preferences') }}</summary>
    <form class="ag-section" @submit.prevent="save">
      <div class="ag-form">
        <div>
          <label for="glaud-language" class="input-label">{{ t('glaud.language') }}</label>
          <select id="glaud-language" v-model="language" class="input">
            <option value="">{{ t('glaud.usePortal') }}</option><option value="en">English</option><option value="zh">中文</option>
            <option v-if="otherLanguage" :value="otherLanguage">{{ otherLanguage }}</option>
          </select>
        </div>
        <div>
          <label for="glaud-format" class="input-label">{{ t('glaud.defaultFormat') }}</label>
          <select id="glaud-format" v-model="format" class="input"><option v-for="f in formats" :key="f" :value="f">{{ t('glaud.' + f) }}</option></select>
        </div>
        <div class="ag-wide">
          <label for="glaud-names" class="input-label">{{ t('glaud.speakerNames') }}</label>
          <textarea id="glaud-names" v-model="names" class="input" rows="3" />
        </div>
      </div>
      <p v-if="message" class="glaud-note" :role="failed ? 'alert' : 'status'">{{ message }}</p>
      <div class="ag-floor"><button class="btn btn-primary" :disabled="busy || !changed">{{ t('glaud.savePreferences') }}</button></div>
    </form>
  </details>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { glaudAPI, httpFailure, isAccessDenied, type Preferences } from '@/api/glaud'

const { t } = useI18n({ useScope: 'parent' })
const props = defineProps<{ value: Preferences }>()
const emit = defineEmits<{ saved: [Preferences]; denied: [] }>()
const formats = ['txt','md','docx'] as const
const language = ref(props.value.language || '')
const otherLanguage = computed(() => ['', 'en', 'zh'].includes(props.value.language) ? '' : props.value.language)
const format = ref(props.value.export_format)
const names = ref(props.value.speaker_names.join('\n'))
const speakers = computed(() => names.value.split(/\r?\n/).map(n => n.trim()).filter(Boolean))
const changed = computed(() => language.value !== (props.value.language || '') || format.value !== props.value.export_format ||
  speakers.value.join('\n') !== props.value.speaker_names.join('\n'))
const busy = ref(false)
const message = ref('')
const failed = ref(false)
watch(() => JSON.stringify(props.value), () => {
  language.value = props.value.language || ''
  format.value = props.value.export_format
  names.value = props.value.speaker_names.join('\n')
})
async function save() {
  busy.value = true
  failed.value = false
  message.value = ''
  try {
    const saved = await glaudAPI.preferences({ language: language.value, export_format: format.value,
      speaker_names: speakers.value })
    emit('saved', saved)
    message.value = t('glaud.saved')
  } catch (e) {
    if (isAccessDenied(e)) emit('denied')
    failed.value = true
    message.value = httpFailure(e).message || t('glaud.actionError')
  } finally { busy.value = false }
}
</script>
