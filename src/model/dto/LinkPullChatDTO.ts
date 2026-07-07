/**
 * 拉取会话列表请求参数，对应后端 LinkPullChatDTO。
 * POST /api/chat/pull-chat，分页拉取某用户收件箱里的会话。
 */
export interface LinkPullChatDTO {
  userId: string
  /** 跳过条数（分页偏移） */
  skip: number
  /** 本次拉取条数 */
  limit: number
}
