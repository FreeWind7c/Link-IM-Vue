/**
 * 查询红包详情请求参数，对应后端 LinkGetRedPacketDTO。
 * packetId 取红包消息 data 体（RedPackData）里的 id。
 */
export interface LinkGetRedPacketDTO {
  /** 红包 id（RedPacket 主键的 hex 串） */
  packetId: string
  /** 查看人 userId：详情含每人抢到的金额，后端要校验其在该会话内 */
  userId: string
}
