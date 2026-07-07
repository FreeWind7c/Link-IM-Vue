/**
 * 上报会话已读位点请求参数，对应后端 LinkReportSessionDto。
 * POST /api/chat/report-session，在离开会话时把该会话的已读 seq 同步给服务端，
 * 用于服务端清未读、做已读回执。
 */
export interface LinkReportSessionDTO {
  /** 上报者（owner）的 uid */
  userId: string
  /** 会话 id */
  chatId: string
  /** owner 已读到的消息 seq */
  lastReadSeq: number
}
