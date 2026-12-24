<template>
  <div :class="$attrs.class">
    <label class="input-label" :class="{ 'ag-auth-label': label }" :for="id">{{ label || t(field.label) }}<span v-if="label">{{ t(field.label) }}</span></label>
    <div class="relative">
      <input
        :id="id"
        v-model="value"
        v-bind="inputAttrs"
        :type="secret && visible ? 'text' : field.type"
        :autocomplete="field.autocomplete"
        :inputmode="kind === 'code' ? 'numeric' : undefined"
        :maxlength="kind === 'code' ? 6 : undefined"
        class="input"
        :class="{ 'ag-auth-code': kind === 'code' }"
        :aria-describedby="hint ? `${id}-aside` : undefined"
        :disabled="disabled"
      />
      <RevealButton v-if="secret" v-model="visible" :disabled="disabled" :aria-controls="id" />
    </div>
    <p v-if="hint" :id="`${id}-aside`" class="ag-auth-aside">{{ hint }}</p>
  </div>
</template>

<script lang="ts">
const fields = {
  email: { label: 'auth.emailLabel', type: 'email', autocomplete: 'username' },
  password: { label: 'auth.passwordLabel', type: 'password', autocomplete: 'current-password' },
  'new-password': { label: 'auth.passwordLabel', type: 'password', autocomplete: 'new-password' },
  'confirm-password': { label: 'auth.confirmPassword', type: 'password', autocomplete: 'new-password' },
  invitation: { label: 'auth.invitationCodeLabel', type: 'text', autocomplete: 'off' },
  code: { label: 'auth.verificationCode', type: 'text', autocomplete: 'one-time-code' }
} as const
</script>

<script setup lang="ts">
import { computed, ref, useAttrs, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import RevealButton from '@/components/common/RevealButton.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{
  kind: keyof typeof fields
  disabled?: boolean
  /** A short rule for what is typed; it stands beside the name. */
  hint?: string
  /** What the field is for, when its kind alone does not say it; the kind then stands beside it. */
  label?: string
}>()
const attrs = useAttrs()
const inputAttrs = computed(() => Object.fromEntries(Object.entries(attrs).filter(([name]) => name !== 'class')))
const value = defineModel<string>({ required: true })
const id = useId()
const visible = ref(false)
const { t } = useI18n()
const field = computed(() => fields[props.kind])
const secret = computed(() => field.value.type === 'password')
</script>
