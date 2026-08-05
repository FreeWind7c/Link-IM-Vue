import type { WalletRecord } from '@/entity'
import {
  WalletInOut,
  WALLET_BIZ_TYPE_TEXT,
  type WalletFlow,
} from '@/model/entity/WalletFlow'

/**
 * 钱包相关的纯函数：金额解析、时间格式化、后端流水 → UI 视图模型。
 */

/**
 * BigDecimal 解析。后端 BigDecimal 序列化后可能是 number 也可能是字符串
 * （字符串是更安全的做法，能避免 JS 双精度丢精度），两种都要能收。
 */
export function toAmount(value: number | string | null | undefined): number {
  if (value == null) return 0
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : 0
}

/** 金额展示：两位小数 + 千分位 */
export function formatMoney(value: number): string {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** 流水时间：毫秒时间戳 → YYYY-MM-DD HH:mm */
export function formatFlowTime(ts?: number): string {
  if (!ts) return ''
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}

/**
 * 后端 WalletFlow → UI 层 WalletRecord。
 * 标题取 bizType 文案，remark 原样带出由 UI 决定要不要展示。
 */
export function flowToRecord(flow: WalletFlow): WalletRecord {
  return {
    id: flow.id,
    title: WALLET_BIZ_TYPE_TEXT[flow.bizType] || '其他',
    type: flow.inOut === WalletInOut.IN ? 'income' : 'expense',
    amount: Math.abs(toAmount(flow.amount)),
    time: formatFlowTime(flow.timestamp),
    remark: flow.remark,
  }
}
