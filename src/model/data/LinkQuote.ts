/**
 * 发送引用消息时携带的引用定位体，对应后端 AbstractMessage.quote 的入参。
 *
 * 发送侧只需传定位字段（被引用消息 id / seq / 所在会话 id），
 * 原消息内容快照（sndName / type / summary / thumbUrl）由后端补全后再下发。
 */
export class LinkQuote {
  /** 被引用消息的 id */
  msgId = ''

  /** 被引用消息的 seq */
  seq = 0

  /** 被引用消息所在会话 id */
  chatId = ''

  constructor(msgId = '', seq = 0, chatId = '') {
    this.msgId = msgId
    this.seq = seq
    this.chatId = chatId
  }
}
