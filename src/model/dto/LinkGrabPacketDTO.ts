/**
 * 抢红包请求参数，对应后端 LinkGrabPacketDto。
 * packetId 取红包消息 data 体（RedPackData）里的 id。
 */
export interface LinkGrabPacketDTO {
  /** 领取人 userId */
  userId: string
  /** 红包消息 id（AbstractMessage.id，即气泡的 backendId） */
  messageId: string
  /** 红包 id（RedPacket 主键的 hex 串） */
  packetId: string
}
