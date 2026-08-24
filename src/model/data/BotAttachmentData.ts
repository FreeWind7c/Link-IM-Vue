/**
 * 机器人消息里的附件类型，对应后端 BotAttachmentData.type 的注释「1图片 2视频 3音频 4文件」。
 *
 * 注意：这是 BotQuestionData.media 内部的附件分类，与 MessageType（1001 文本 / 1002 图片…）
 * 不是一回事——AIBotMessageDTO.type 用的是机器人自己那套「1 文本 / 2 媒体」，这里的 type 用下面这套。
 */
export enum BotAttachmentType {
  /** 图片 */
  IMAGE = 1,
  /** 视频 */
  VIDEO = 2,
  /** 音频 */
  AUDIO = 3,
  /** 文件 */
  FILE = 4,
}

/**
 * 机器人消息的附件数据，对应后端 com.link.im.entity.data.bot.BotAttachmentData。
 *
 * 它**不是** BaseBotData 的子类，只作为 BotQuestionData.media 的嵌套对象出现；
 * 提问文本在外层的 BotQuestionData.question 里，这里只放附件地址（OSS 上传后的 URL）。
 */
export class BotAttachmentData {
  /** 附件类型：1图片 2视频 3音频 4文件 */
  type: BotAttachmentType = BotAttachmentType.IMAGE

  /** 附件 URL */
  url: string = ''

  constructor(type: BotAttachmentType = BotAttachmentType.IMAGE, url: string = '') {
    this.type = type
    this.url = url
  }
}
