<template>
  <details class="glaud-block glaud-narrow">
    <summary>{{ t('glaud.preferences') }}</summary>
    <form class="glaud-form" @submit.prevent="save">
      <label>{{ t('glaud.language') }}
        <select v-model="language">
          <option value="">{{ t('glaud.usePortal') }}</option><option value="en">English</option><option value="zh">中文</option>
          <option v-if="otherLanguage" :value="otherLanguage">{{ otherLanguage }}</option>
        </select>
      </label>
      <label>{{ t('glaud.defaultFormat') }}
        <select v-model="format"><option v-for="f in formats" :key="f" :value="f">{{ t('glaud.' + f) }}</option></select>
      </label>
      <label>{{ t('glaud.speakerNames') }}<textarea v-model="names" rows="3" /></label>
      <button class="btn btn-secondary" :disabled="busy">{{ t('glaud.savePreferences') }}</button>
      <p v-if="message" :role="failed ? 'alert' : 'status'">{{ message }}</p>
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
      speaker_names: names.value.split(/\r?\n/).map(n => n.trim()).filter(Boolean) })
    emit('saved', saved)
    message.value = t('glaud.saved')
  } catch (e) {
    if (isAccessDenied(e)) emit('denied')
    failed.value = true
    message.value = httpFailure(e).message || t('glaud.actionError')
  } finally { busy.value = false }
}
</script>
