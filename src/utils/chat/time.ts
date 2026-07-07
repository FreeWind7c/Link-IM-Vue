/**
 * 时间格式化相关的纯函数。
 */

/** 简易时间戳（HH:mm），取当前时间 */
export function nowTime(): string {
  const d = new Date()
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}

/** 把后端毫秒时间戳格式化成 HH:mm，缺省/非法时回退到当前时间 */
export function formatTime(ts?: number): string {
  if (!ts) return nowTime()
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return nowTime()
  const h = String(d.getHours()).padStart(2, '0')
  const m = String(d.getMinutes()).padStart(2, '0')
  return `${h}:${m}`
}
