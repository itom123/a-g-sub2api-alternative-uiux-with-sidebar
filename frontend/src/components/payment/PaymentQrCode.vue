<template>
  <!-- The code to scan, with the wallet's mark on a white tile in its middle (error level M carries it). The canvas keeps
       its own quiet margin: a customer can save it and scan it from an album. -->
  <canvas ref="canvas" class="pay-qr-code"></canvas>
  <span v-if="logo" class="pay-qr-mark"><img :src="logo" alt="" /></span>
</template>

<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import QRCode from 'qrcode'
import { isBuiltInAlipayMethod, isBuiltInWxpayMethod } from './providerConfig'
import alipayIcon from '@/assets/icons/alipay.svg'
import wxpayIcon from '@/assets/icons/wxpay.svg'

const props = defineProps<{ value: string; method: string }>()
const canvas = ref<HTMLCanvasElement | null>(null)
const logo = computed(() => isBuiltInAlipayMethod(props.method) ? alipayIcon : isBuiltInWxpayMethod(props.method) ? wxpayIcon : '')

async function draw() {
  if (canvas.value && props.value) await QRCode.toCanvas(canvas.value, props.value, { width: 240, margin: 2, errorCorrectionLevel: 'M' })
}
onMounted(draw)
watch(() => props.value, draw)
defineExpose({ canvas })
</script>

<style scoped>
.pay-qr-code { display: block; }
.pay-qr-mark { position: absolute; inset: 0; display: grid; place-items: center; width: 40px; height: 40px; margin: auto; pointer-events: none; }
.pay-qr-mark > img { box-sizing: border-box; width: 40px; height: 40px; padding: 4px; background: #fff; }
</style>
