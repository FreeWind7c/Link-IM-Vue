/**
 * 红包状态变更推送体，对应后端 com.link.im.model.LinkRedPacketUpdate。
 * 随 EventType.UPDATE_RED_PACKET(1022) 下发。
 *
 * messageId 是红包消息的后端 id（AbstractMessage.id，即气泡的 backendId），
 * 用它 + chatId 定位到本地那条消息，把封面状态刷成最新值。
 */
export interface LinkRedPacketUpdate {
  /** 红包消息所在会话 id（Conversation.chatId） */
  chatId: string
  /** 红包消息的后端 id */
  messageId: string
  /** 红包 id（RedPacket 主键的 hex 串） */
  packetId: string
  /** 变更后的状态：0 进行中 1 已抢完 2 已过期退款，取值见 RedPackStatus */
  status: number
}
