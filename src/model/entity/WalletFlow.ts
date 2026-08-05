/**
 * 钱包流水，对应后端 WalletFlow（collection: wallet_flow）。
 *
 * 注意 amount 后端是 BigDecimal，序列化成 JSON 后可能是数字也可能是字符串
 * （取决于后端 Jackson 配置），前端统一按 number | string 收，用时再转。
 */
export interface WalletFlow {
  /** 来自 BaseEntity，ObjectId 十六进制串；也是游标分页的 cursor */
  id: string
  userId?: string
  amount: number | string
  /** 收支类型，0=支出，1=收入 */
  inOut: number
  /** 业务类型，取值见 WalletBizType */
  bizType: number
  /** 业务详情 id */
  bizDetailId?: string
  /** 备注 */
  remark?: string
  /** 发生时间（毫秒时间戳） */
  timestamp: number
}

/** 收支类型 */
export const WalletInOut = {
  /** 支出 */
  OUT: 0,
  /** 收入 */
  IN: 1,
} as const

/** 业务类型（与后端 WalletFlow.biz_type 对齐） */
export const WalletBizType = {
  /** 红包 */
  RED_PACKET: 1,
  /** 转账 */
  TRANSFER: 2,
  /** 充值 */
  TOP_UP: 3,
  /** 提现 */
  WITHDRAW: 4,
  /** 退款 */
  REFUND: 5,
  /** 后台充值 */
  BACKEND_TOP_UP: 6,
} as const

/** 业务类型 → 展示文案 */
export const WALLET_BIZ_TYPE_TEXT: Record<number, string> = {
  [WalletBizType.RED_PACKET]: '红包',
  [WalletBizType.TRANSFER]: '转账',
  [WalletBizType.TOP_UP]: '充值',
  [WalletBizType.WITHDRAW]: '提现',
  [WalletBizType.REFUND]: '退款',
  [WalletBizType.BACKEND_TOP_UP]: '后台充值',
}
