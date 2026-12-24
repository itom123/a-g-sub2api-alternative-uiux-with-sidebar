<template>
  <!-- The code to scan, with the wallet's mark on a white tile in its middle (error level M carries it). The canvas keeps
       its own quiet margin: a customer can save it and scan it from an album. -->
  <div class="pay-qr">
    <canvas ref="canvas" class="pay-qr-code"></canvas>
    <span v-if="logo" class="pay-qr-mark" :style="tile"><img :src="logo" alt="" /></span>
  </div>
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

const SIZE = 240
const MARGIN = 2
/** The tile covers whole modules of the code, about 40px of them, so none is left as a sliver at its edge. */
const tile = ref({ top: '100px', left: '100px', width: '40px', height: '40px' })

async function draw() {
  if (!canvas.value || !props.value) return
  const modules = QRCode.create(props.value, { errorCorrectionLevel: 'M' }).modules.size
  const pitch = SIZE / (modules + 2 * MARGIN)
  const beside = Math.floor(20 / pitch)
  const start = Math.ceil((MARGIN + (modules - 1) / 2 - beside) * pitch)
  const end = Math.ceil((MARGIN + (modules + 1) / 2 + beside) * pitch)
  tile.value = { top: `${start}px`, left: `${start}px`, width: `${end - start}px`, height: `${end - start}px` }
  await QRCode.toCanvas(canvas.value, props.value, { width: SIZE, margin: MARGIN, errorCorrectionLevel: 'M' })
}
onMounted(draw)
watch(() => props.value, draw)
defineExpose({ canvas })
</script>

<style scoped>
.pay-qr { position: relative; }
.pay-qr-code { display: block; }
.pay-qr-mark { position: absolute; pointer-events: none; }
.pay-qr-mark > img { box-sizing: border-box; width: 100%; height: 100%; padding: var(--ag-space-02); background: #fff; }
</style>
