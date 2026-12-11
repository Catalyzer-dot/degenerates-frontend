export const BEIJING_TIME_ZONE = 'Asia/Shanghai'

const beijingDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BEIJING_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const beijingClockFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: BEIJING_TIME_ZONE,
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

const BEIJING_WEEKDAYS = new Set(['Mon', 'Tue', 'Wed', 'Thu', 'Fri'])

export function toNumber(value: string | null | undefined): number | null {
  const trimmed = value?.trim()
  if (!trimmed) return null
  const parsed = Number(trimmed)
  return Number.isFinite(parsed) ? parsed : null
}

/** 获取北京时间（Asia/Shanghai）对应的 YYYY-MM-DD 日期字符串 */
export function getBeijingDateString(date = new Date()): string {
  const parts = beijingDateFormatter.formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value ?? ''
  const month = parts.find((part) => part.type === 'month')?.value ?? ''
  const day = parts.find((part) => part.type === 'day')?.value ?? ''
  return `${year}-${month}-${day}`
}

/** 按北京时间（Asia/Shanghai）判断日期或时间戳前缀是否属于当日 */
export function isTodayDate(value: string | null | undefined, now = new Date()): boolean {
  if (!value) return false
  return value.trim().slice(0, 10) === getBeijingDateString(now)
}

function getBeijingClock(date = new Date()): { isWeekday: boolean; minutes: number } {
  const parts = beijingClockFormatter.formatToParts(date)
  const weekday = parts.find((part) => part.type === 'weekday')?.value ?? ''
  const hour = Number(parts.find((part) => part.type === 'hour')?.value ?? '0') % 24
  const minute = Number(parts.find((part) => part.type === 'minute')?.value ?? '0')
  return {
    isWeekday: BEIJING_WEEKDAYS.has(weekday),
    minutes: hour * 60 + minute,
  }
}

export function isBeijingWeekday(date = new Date()): boolean {
  return getBeijingClock(date).isWeekday
}

export function pct(v: string | number | null | undefined): string {
  if (v === '' || v == null) return '—'
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return '—'
  const sign = n > 0 ? '+' : ''
  return `${sign}${n.toFixed(2)}%`
}

export function pctClass(v: string | number | null | undefined): string {
  if (v === '' || v == null) return ''
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n) || n === 0) return ''
  // A 股惯例：红涨绿跌
  return n > 0 ? 'up' : 'down'
}

export function num(v: string | number | null | undefined, digits = 2): string {
  if (v === '' || v == null) return '—'
  const n = typeof v === 'number' ? v : Number(v)
  if (!Number.isFinite(n)) return '—'
  return n.toFixed(digits)
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return value.toLocaleString('zh-CN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function formatSignedMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return `${value > 0 ? '+' : ''}${formatMoney(value)}`
}

export function isTradeMinute(d = new Date()): boolean {
  const { isWeekday, minutes } = getBeijingClock(d)
  if (!isWeekday) return false
  return (
    (minutes >= 9 * 60 + 30 && minutes <= 11 * 60 + 30) ||
    (minutes >= 13 * 60 && minutes <= 15 * 60)
  )
}

/** 北京时间工作日 15:00 之后（已收盘，能拿到今日收盘价）*/
export function isAfterClose(d = new Date()): boolean {
  const { isWeekday, minutes } = getBeijingClock(d)
  if (!isWeekday) return false
  return minutes > 15 * 60
}

export function formatDateTime(s: string | undefined): string {
  if (!s) return ''
  return s.length > 16 ? s.slice(0, 16).replace('T', ' ') : s
}
