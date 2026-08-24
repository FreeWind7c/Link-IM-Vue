import type { BaseBotData } from '@/model/data'

/** AIBotMessageDTO.senderType：消息由谁发出 */
export enum BotSenderType {
  /** 用户提问 */
  USER = 1,
  /** AI 回答 */
  AI = 2,
}

/**
 * 机器人（AI）消息，对应后端 com.link.im.entity.message.ai.AIBotMessageDTO。
 *
 * 与 AbstractMessage 的差异（别直接套用单聊那套）：
 *  - 不继承 AbstractMessage：后端 AIBotMessageDTO 是独立 DTO，两条继承链无关；
 *  - data 是 **BaseBotData 对象**（发送时包装成 BotQuestionData），走 JSON 对象嵌套，
 *    不是字符串——后端收到后自行转 JSON 存库；
 *  - sndId / rcvId 后端是 String（不是 AbstractMessage 里的 ObjectId），前端照发十六进制串；
 *  - 没有 state / quote / atMe：机器人会话不支持引用与 @提及；
 *  - 没有 type：消息是文本还是媒体看 data.media 有没有值，发送方看 senderType。
 *
 * 协议 action 为 EventType.BOT_MESSAGE(1023)。
 */
export class AIBotMessageDTO {
  /** 消息唯一 id（24 位十六进制的 ObjectId 串，由 genMessageId() 生成） */
  id = ''

  /** 序列号，由后端 MessageSeqAllocator 分配，发送时填 0 */
  seq = 0

  /**
   * 发送方：1 用户、2 AI。取代了原来的 type 字段——消息是文本还是媒体，
   * 直接看 data 里有没有 media，不再由消息体上的类型字段决定。
   */
  senderType: BotSenderType = BotSenderType.USER

  /** 会话 id */
  chatId = ''

  /** 发送者 id */
  sndId = ''

  /** 接收者 id（机器人的 uid） */
  rcvId = ''

  /** 消息数据体：发送时为 BotQuestionData（question + 可选 media） */
  data!: BaseBotData

  /** 时间戳（毫秒） */
  timestamp = 0
}
