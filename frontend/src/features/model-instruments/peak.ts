import { onBeforeUnmount, onMounted, ref } from 'vue'
import type { PlazaTimePricing } from '@/api/modelPlaza'

const minutes = (text: string) => { const [hour, minute] = text.split(':').map(Number); return hour! * 60 + (minute ?? 0) }

/** The hour of the day in the zone of the price, and the factor that applies at that time (1 in standard hours). */
export function peakAt(time: PlazaTimePricing, at: number): { minute: number; factor: number } {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: time.timezone, weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at).map(part => [part.type, part.value]))
  const minute = Number(parts.hour) * 60 + Number(parts.minute)
  const free = time.weekdays_only && ['Sat', 'Sun'].includes(parts.weekday!)
  const period = free ? undefined : time.periods.find(entry => minute >= minutes(entry.start_time) && minute < minutes(entry.end_time))
  return { minute, factor: period?.multiplier ?? 1 }
}
/** The present, once a minute. */
export function useMinute() {
  const now = ref(Date.now())
  let timer: ReturnType<typeof setInterval> | undefined
  onMounted(() => { timer = setInterval(() => { now.value = Date.now() }, 60_000) })
  onBeforeUnmount(() => clearInterval(timer))
  return now
}
/** "Asia/Shanghai" as people say it. */
export const zoneName = (zone: string, zh: boolean) => zone === 'Asia/Shanghai' ? (zh ? '北京时间' : 'China time') : zone.split('/').pop()!.replace('_', ' ')
