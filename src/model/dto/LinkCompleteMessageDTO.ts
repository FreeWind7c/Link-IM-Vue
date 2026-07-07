/**
 * 补洞（seq 补齐）请求参数，对应后端 LinkCompleteMessageDto。
 * POST /api/message/complete-message：当收到的消息 seq 与本地会话最新 seq 之间出现空洞
 * （中间漏了消息）时，按 [from, to] 区间拉取缺失的消息补齐入库。
 */
export interface LinkCompleteMessageDTO {
  /** 会话 id */
  chatId: string
  /** 会话类型：单聊=1，群聊=2 */
  sessionType: number
  /** 当前登录用户自己的 uid（字符串）。仅群聊（sessionType=2）必传，单聊不传 */
  userId?: string
  /** 区间起点：补洞前的本地会话最新 seq */
  from: number
  /** 区间终点：本次收到消息携带的 seq */
  to: number
}
