import { BaseBotData } from './BaseBotData'

/**
 * 机器人回答数据体，对应后端 com.link.im.entity.data.bot.BotAnswerData。
 *
 * 下行（后端拿到大模型结果后回推）的 AIBotMessageDTO.data 是这个类：只有 answer 正文，
 * 没有 media——上行提问才用 BotQuestionData（question + 可选 media）。
 */
export class BotAnswerData extends BaseBotData {
  answer = ''

  constructor(answer = '') {
    super()
    this.answer = answer
  }
}
