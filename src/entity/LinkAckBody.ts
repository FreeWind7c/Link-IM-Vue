/**
 * 后端 ACK 回包数据体：除消息 id 外，还携带该消息所属会话 chatId 与后端分配的 seq。
 * 对应 EventType.ACK 帧 body。
 */
export interface LinkAckBody {
  id: string
  chatId?: string
  seq?: number
}
