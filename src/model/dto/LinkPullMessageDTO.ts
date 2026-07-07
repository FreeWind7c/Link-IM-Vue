/**
 * 拉取聊天记录请求参数，对应后端 LinkPullMessageDto。
 * POST /api/message/pull-message，按会话分页拉取历史消息。
 */
export interface LinkPullMessageDTO {
  /** 会话 id */
  chatId: string
  /** 会话类型：单聊=1，群聊=2 */
  sessionType: number
  /** 当前登录用户自己的 uid（字符串）。仅群聊（sessionType=2）必传，单聊不传 */
  userId?: string
  /** 跳过条数（分页偏移） */
  skip: number
  /** 本次拉取条数 */
  limit: number
}
