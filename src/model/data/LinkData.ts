/**
 * 消息数据体基类，对应后端 com.link.im.model.data.LinkData（抽象类，无字段）。
 * 各类消息内容（文本/图片/语音等）均继承自它，作为 AbstractMessage.data 的类型。
 */
export abstract class LinkData {}
