import type { LinkData } from '@/model/data/LinkData'
import type { LinkQuote } from '@/model/data/LinkQuote'

/**
 * 消息基类，对应后端 com.link.im.model.message.AbstractMessage。
 * 后端接收的就是 AbstractMessage（多态），子类有 LinkDefaultMessage、LinkGroupMessage。
 */
export abstract class AbstractMessage {
  /** 消息唯一 id */
  id = ''
  /** 序列号 */
  seq = 0
  /** 消息类型（对应后端 MessageType，如文本 1001、图片 1002） */
  type = 0
  /** 会话 id */
  chatId = ''
  /** 发送者 id */
  sndId = ''
  /** 接收者 id */
  rcvId = ''
  /** 消息状态 */
  state = 0
  /** 消息数据体（文本/图片/语音等） */
  data!: LinkData
  /** 时间戳（毫秒） */
  timestamp = 0
  /**
   * 是否 @我：后端逐成员计算好下发，前端不用自己比对 mentions。
   * 仅用作「实时推送」信号——收到时把该消息 seq 追加进会话 atList（未读 @我 列表）；
   * 不入库消息记录（pull-message 不含此字段）。仅群聊文本消息可能为 true。
   */
  atMe?: boolean
  /**
   * 引用消息：引用别的消息时才有，普通消息为 null。
   * 发送侧只填定位字段（msgId/seq/chatId）；后端补全 sndName/type/summary/thumbUrl 后下发。
   */
  quote?: LinkQuote | null
}
