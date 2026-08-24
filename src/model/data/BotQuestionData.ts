import { BaseBotData } from './BaseBotData'
import type { BotAttachmentData } from './BotAttachmentData'

/**
 * 机器人提问数据体，对应后端 com.link.im.entity.data.bot.BotQuestionData。
 *
 * 发送机器人消息时 AIBotMessageDTO.data 一律包装成这个类——纯文本与带图/带视频/带文件提问
 * 用的是同一个数据体，区别只在 data 有没有值：
 *  - 纯文本提问：question 为问题原文，data 为空数组或不带；
 *  - 附件提问：question 是随附件一起提的问题（可为空串），data 里放附件列表（类型 + URL）。
 *
 * 机器人会话不支持 @提及与引用，因此不像 LinkTextData 那样带 mentions/mentionAll。
 */
export class BotQuestionData extends BaseBotData {
  question = ''

  data?: BotAttachmentData[]

  constructor(question = '', data?: BotAttachmentData[]) {
    super()
    this.question = question
    this.data = data
  }
}
