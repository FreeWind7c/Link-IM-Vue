/**
 * 红包领取记录，对应后端 LinkRedPacketRecordVO。
 * amount 是 BigDecimal，序列化后可能是数字也可能是字符串，用 toAmount 统一解析。
 */
export interface LinkRedPacketRecordVO {
  /** 领取人 userId */
  userId: string
  /** 领取人头像 url */
  avatar?: string
  /** 领取人昵称 */
  nickname?: string
  /** 领到的金额 */
  amount: number | string
}

/**
 * 红包详情，对应后端 LinkRedPacketVO（GET /api/red-pack/get-red-packet 的返回体）。
 * records 为已领取记录，按后端给的顺序展示（通常是领取时间倒序）。
 */
export interface LinkRedPacketVO {
  /** 红包 id */
  id: string
  /** 红包总金额 */
  totalAmount: number | string
  /** 剩余未领取金额 */
  remainAmount: number | string
  /** 红包总份数 */
  totalCount: number
  /** 剩余未领取份数 */
  remainCount: number
  /** 已领取记录 */
  records?: LinkRedPacketRecordVO[]
}
