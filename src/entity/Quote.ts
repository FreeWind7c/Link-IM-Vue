/**
 * 引用消息（被引用的原消息快照，UI 层视图模型）。
 *
 * 一条消息引用了另一条消息时，气泡上方展示一条引用条：原发送者昵称 : summary。
 * summary / thumbUrl 均由后端算好下发，前端直接展示，不再解析原消息 data。
 * 跳转定位统一用 seq + chatId（见 useChatController.jumpToQuote）。
 */
export interface MessageQuote {
  /** 被引用消息的 id */
  msgId: string
  /** 被引用消息的 seq —— 点击引用条跳转定位就靠它 */
  seq: number
  /** 被引用消息所在会话 id */
  chatId: string
  /** 原发送者 id */
  sndId: string
  /** 原发送者昵称（引用条展示 "昵称 : summary"） */
  sndName: string
  /** 原消息业务类型（MessageType），用于渲染引用预览 */
  type: number
  /** 引用预览文案（后端已算好，直接显示，如 "[图片]"、文本正文） */
  summary: string
  /** 缩略图 url（仅图片/视频引用时有，文本时为空） */
  thumbUrl?: string
}
