import { LinkData } from './LinkData'

/**
 * 红包消息数据，对应后端 com.link.im.model.data.RedPackData。
 *
 * 红包封面只用得到 blessing（祝福语）+ status（状态）两项，
 * 其余字段（id / amount / totalCount）用于点开后拉详情与展示「共 N 个」。
 */
export class LinkRedPackData extends LinkData {
  /**
   * 红包 id（后端 RedPacket 主键的 hex 串）。
   * 后端存 String 而非 ObjectId：消息要经 Jackson 过 MQ 推到端上，
   * ObjectId 序列化后是个对象（timestamp/date/…），消费端还原不回来。
   */
  id: string = ''

  /** 红包总金额（BigDecimal，序列化后可能是数字或字符串） */
  amount: number | string = 0

  /** 状态：0 进行中 1 已抢完 2 已过期退款，与后端 RedPacket.status 对齐 */
  status: number = 0

  /** 祝福语 */
  blessing: string = ''

  /** 红包总份数。单聊红包恒为 1，拼手气红包用于渲染「共 N 个」 */
  totalCount: number = 0

  /**
   * 已领取该红包的用户 id 列表，对应后端 RedPackData.claimantIds（Mongo 字段 claimant_ids）。
   *
   * 后端每抢一次都 addToSet 进这条红包消息，并随抢红包系统消息
   * （SystemGrabRedPacketData，带 packetMessageId）推给会话内成员，
   * 端上据此把红包气泡从「领取红包」刷成「已领取」——不必点开就知道自己领过没有。
   */
  claimantIds: string[] = []
}

/** 红包状态，对应后端 RedPacket.status */
export const RedPackStatus = {
  /** 进行中：还有剩余份数，可以抢 */
  ONGOING: 0,
  /** 已抢完 */
  FINISHED: 1,
  /** 已过期，未领取部分已退回发送方 */
  EXPIRED: 2,
} as const
