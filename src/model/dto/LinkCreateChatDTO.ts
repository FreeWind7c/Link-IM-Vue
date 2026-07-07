/**
 * 创建会话请求参数，对应后端 LinkCreateChatDto。
 * POST /api/chat/create-chat，为 userId 与 targetId 之间建立一条会话。
 */
export interface LinkCreateChatDTO {
  userId: string
  targetId: string
}
