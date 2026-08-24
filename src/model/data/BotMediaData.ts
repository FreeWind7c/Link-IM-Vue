/**
 * 机器人消息里的媒体类型，对应后端 BotMediaData.type 的注释「1图片 2视频 3音频」。
 *
 * 注意：这是 BotQuestionData.media 内部的媒体分类，与 MessageType（1001 文本 / 1002 图片…）
 * 不是一回事——AIBotMessageDTO.type 用的是机器人自己那套「1 文本 / 2 媒体」，这里的 type 用下面这套。
 */
export enum BotMediaType {
  /** 图片 */
  IMAGE = 1,
  /** 视频 */
  VIDEO = 2,
  /** 音频 */
  AUDIO = 3,
}

/**
 * 机器人消息的媒体数据，对应后端 com.link.im.entity.data.bot.BotMediaData。
 *
 * 它**不是** BaseBotData 的子类，只作为 BotQuestionData.media 的嵌套对象出现；
 * 提问文本在外层的 BotQuestionData.question 里，这里只放媒体地址（OSS 上传后的 URL）。
 */
export class BotMediaData {
  type: BotMediaType = BotMediaType.IMAGE

  urls: string[] = []

  constructor(type: BotMediaType = BotMediaType.IMAGE, urls: string[] = []) {
    this.type = type
    this.urls = urls
  }
}
