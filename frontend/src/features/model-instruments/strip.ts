import { useI18n } from 'vue-i18n'
import type { StripCell } from './status'

/** When a part of the range was: hours alone within a day, with the date over more days, the date alone where `short`. */
export function usePartName() {
  const { locale } = useI18n()
  return (cell: Pick<StripCell, 'start' | 'end'>, span: number, short = false) => {
    const long = span > 26 * 3_600_000
    const whole = cell.end - cell.start >= 86_400_000 || (short && long)
    const format = new Intl.DateTimeFormat(locale.value, long ? { month: '2-digit', day: '2-digit', ...(whole ? {} : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) } : { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    return whole ? format.format(cell.start) : `${format.format(cell.start)}–${new Intl.DateTimeFormat(locale.value, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(cell.end)}`
  }
}
