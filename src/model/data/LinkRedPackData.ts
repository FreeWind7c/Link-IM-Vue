import { LinkData } from './LinkData'

/**
 * 红包消息数据，对应后端 com.link.im.entity.data.RedPackData。
 *
 * <p>包含完整的红包信息：静态快照（id、总额、祝福语、总份数）+ 动态字段（剩余金额、剩余份数、状态、领取人列表）。
 * <p>前端直接从 message.data 渲染红包，不再查询红包表。
 * <p>通过 UPDATE_RED_PACKET 事件实时更新消息中的红包状态。
 */
export class LinkRedPackData extends LinkData {
  /**
   * 红包 id（后端 RedPacket 主键的 hex 串）。
   * 后端存 String 而非 ObjectId：消息要经 Jackson 过 MQ 推到端上，
   * ObjectId 序列化后是个对象（timestamp/date/…），消费端还原不回来。
   */
  id: string = ''

  /** 红包总金额（BigDecimal，序列化后可能是数字或字符串） */
  totalAmount: number | string = 0

  /** 祝福语 */
  blessing: string = ''

  /** 红包总份数。单聊红包恒为 1，拼手气红包用于渲染「共 N 个」 */
  totalCount: number = 0

  /** 剩余可抢金额（抢一次原子扣减） */
  remainAmount: number | string = 0

  /** 剩余可抢份数（抢一次原子 -1，抢到 0 即抢完） */
  remainCount: number = 0

  /** 红包状态：0 进行中 1 已抢完 2 已过期退款 */
  status: number = 0

  /** 已领取该红包的用户 id 列表 */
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
