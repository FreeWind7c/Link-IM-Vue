/**
 * 会话信息视图对象，对应后端 LinkChatInfoVO。
 * /api/chat/pull-chat 返回的是它的列表，用于渲染左侧会话栏。
 */
export interface LinkChatInfoVO {
  chatId: string
  /** 会话类型：单聊 / 群聊（与后端约定一致） */
  type: number
  /**
   * 会话分类（ChatSessionCategory）：0 用户、1 系统、2 机器人。
   * 为 2 时聊天走 EventType.BOT_MESSAGE(1023) + AIBotMessageDTO，而不是 DEFAULT_MESSAGE。
   * 后端仅单聊会话（createSingleVo）下发该字段，群聊恒为 0。
   */
  category: number
  /** 会话标题（单聊为对方昵称，群聊为群名） */
  title: string
  avatar: string
  /** 这条会话属于谁的收件箱（owner 的 uid） */
  ownerId: string
  /** 对端 id：单聊为对方 uid，群聊为 groupId */
  targetId: string
  /** 未读数（owner 私有） */
  unreadCount: number
  /** owner 已读到的消息 seq */
  lastReadSeq: number
  /** 会话内最新一条消息的 seq */
  lastMsgSeq: number
  /** 最后一条消息的摘要（列表直接展示） */
  lastMsgSummary: string
  /** 最后一条消息的业务类型（MessageType：文本 1001、通知 1006…），用于决定摘要如何展示 */
  lastMsgType: number
  /** 最后一条消息的时间戳（毫秒） */
  lastMsgTime: number
  /** 是否置顶（owner 私有） */
  showTop: boolean
  /** 是否免打扰（owner 私有） */
  silence: boolean
  /** 是否从聊天栏移除（owner 私有，仅隐藏列表项不删历史） */
  hidden: boolean
  /** 会话是否可聊天：false 时（如被移出群）不可输入/发送/上传 */
  active: boolean
  /**
   * 我在该会话里「还没读的、@了我的那些消息」的 seq，从旧到新排序，最多 10 个，可能为空。
   * 空 → 无未读 @我；非空 → 有，length 即「N 条 @我」。
   * 一旦调用 /chat/report-session（进/出会话上报已读），后端会清空该会话的 atList。
   */
  atList?: number[]
}
