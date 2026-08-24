/**
 * 红包状态变更推送体，对应后端 com.link.common.core.model.redpack.LinkRedPacketUpdate。
 * 随 EventType.UPDATE_RED_PACKET(1022) 下发。
 *
 * 后端在抢红包和过期退款时推送此事件，前端据此更新本地红包状态缓存。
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
  /** 本次领取人 id（抢红包时有值，过期退款时为 null） */
  claimantId: string | null
  /** 剩余份数 */
  remainCount: number
  /** 剩余金额 */
  remainAmount: number | string
}
