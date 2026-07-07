import type { LinkData } from '@/model/data/LinkData'
import type { LinkQuote } from '@/model/data/LinkQuote'

/**
 * 聊天记录视图对象，对应后端 LinkDefaultMessageVo。
 * /api/message/pull-message 返回的是它的列表，字段与 AbstractMessage 基本对齐。
 */
export interface LinkDefaultMessageVO {
  /** 消息唯一 id */
  id: string
  /** 序列号（后端分配，用于排序） */
  seq: number
  /** 业务消息类型（MessageType：文本 1001、图片 1002…） */
  type: number
  /** 会话 id */
  chatId: string
  /** 发送者 id */
  sndId: string
  /** 接收者 id */
  rcvId: string
  /** 消息状态 */
  state: number
  /** 消息数据体（文本/图片/语音等） */
  data: LinkData
  /** 时间戳（毫秒） */
  timestamp: number
  /** 引用消息：引用别的消息时才有，否则为 null（后端已补全内容快照） */
  quote?: LinkQuote | null
}
