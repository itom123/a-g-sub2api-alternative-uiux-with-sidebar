<template>
  <div>
    <label class="input-label" :for="id">{{ t(field.label) }}</label>
    <div class="flex flex-wrap items-center gap-3">
      <div class="relative min-w-0 flex-[1_1_7rem]">
        <input
          :id="id"
          v-model="value"
          v-bind="$attrs"
          :type="secret && visible ? 'text' : field.type"
          :autocomplete="field.autocomplete"
          :inputmode="kind === 'code' ? 'numeric' : undefined"
          :maxlength="kind === 'code' ? 6 : undefined"
          class="input w-full"
          :class="{ 'oauth-secret': secret }"
          :placeholder="field.prompt ? t(field.prompt) : '123456'"
          :disabled="disabled"
        />
        <RevealButton v-if="secret" v-model="visible" :disabled="disabled" :aria-controls="id" />
      </div>
      <slot />
    </div>
  </div>
</template>

<script lang="ts">
const fields = {
  email: { label: 'auth.emailLabel', prompt: 'auth.emailPlaceholder', type: 'email', autocomplete: 'username' },
  password: { label: 'auth.passwordLabel', prompt: 'auth.passwordPlaceholder', type: 'password', autocomplete: 'current-password' },
  'new-password': { label: 'auth.passwordLabel', prompt: 'auth.createPasswordPlaceholder', type: 'password', autocomplete: 'new-password' },
  invitation: { label: 'auth.invitationCodeLabel', prompt: 'auth.invitationCodePlaceholder', type: 'text', autocomplete: 'off' },
  code: { label: 'auth.verificationCode', prompt: '', type: 'text', autocomplete: 'one-time-code' }
} as const
</script>

<script setup lang="ts">
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import RevealButton from '@/components/common/RevealButton.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps<{ kind: keyof typeof fields; disabled?: boolean }>()
const value = defineModel<string>({ required: true })
const id = useId()
const visible = ref(false)
const { t } = useI18n()
const field = computed(() => fields[props.kind])
const secret = computed(() => field.value.type === 'password')
</script>

<style scoped>
:root body input.oauth-secret:not(#ag) {
  padding-inline-end: 46px !important;
}
</style>
