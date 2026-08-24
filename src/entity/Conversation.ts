import type { Message } from './Message'

/**
 * 聊天栏里的一个会话（UI 层视图模型）。
 * 由本地会话表记录（StoredSession）或后端会话 VO（LinkChatInfoVO）合并构建。
 */
export interface Conversation {
  id: string // 对端 id：单聊为对方 userId，群聊为 groupId（消息收发以此为 conversationId/rcvId）
  chatId: string // 会话记录 id（来自 LinkChatInfoVO.chatId）
  type: number // 会话类型（来自后端）
  /** 会话分类（ChatSessionCategory）：0 用户、1 系统、2 机器人。2 → 发消息走 BOT_MESSAGE */
  category?: number
  name: string
  avatar: string // 头像 URL（可能为空，空时用首字母占位）
  color: string
  lastMsgSummary: string
  time: string
  unread: number
  online: boolean
  isGroup?: boolean
  // 来自 LinkChatInfoVO
  ownerId?: string // 该会话属于谁的收件箱（owner uid）
  lastReadSeq: number // owner 已读到的消息 seq
  lastMsgSeq: number // 会话内最新一条消息的 seq
  showTop?: boolean
  silence?: boolean
  hidden?: boolean
  /** 会话是否可聊天：false 时（如被移出群）不可输入/发送/上传 */
  active?: boolean
  lastMsgTime?: number
  /** 最后一条消息的业务类型（MessageType），决定列表摘要如何展示（通知 1006 需按规则解析） */
  lastMsgType?: number
  /**
   * 未读的「@了我」消息的 seq 列表（从旧到新，最多 10）。
   * 非空 → 列表显示 "[有人@我]" 前缀/红点、进会话显示浮动跳转按钮；进会话上报已读后清空。
   */
  atList?: number[]
  /** 最后一条消息的发送者群昵称（群聊列表摘要用 "昵称:内容"，自己发的/单聊为空） */
  lastMsgSndName?: string
  /** 最后一条消息是否本人发出（本人发的群消息摘要不加发送者前缀） */
  lastMsgFromMe?: boolean
  /** 最后一条消息是否含 @（@消息摘要不加发送者前缀，直接展示 @昵称 正文） */
  lastMsgHasMention?: boolean
  messages: Message[]
}
