import type { MessageKind } from './MessageKind'
import type { LinkMention } from '@/model/data'
import type { MessageQuote } from './Quote'

/** 通知消息里的相关用户（操作人 / 成员） */
export interface NoticeUser {
  id: string
  name: string
}

/**
 * 群通知的展示数据（由 NOTICE_MESSAGE 的 data 体解析而来）。
 * 用通用结构兼容两种通知：
 *  - 入群（JoinGroupNoticeData，type=1）：operator=inviter，members=joinUsers；
 *  - 移除（RemoveGroupNoticeData，type=2）：operator=operationUser，members=removeUsers。
 * 具体措辞由气泡 / 列表按「当前用户视角 + type」在渲染时决定。
 */
export interface NoticeInfo {
  /** 通知子类型：1=加入群聊，2=移除群成员 */
  type: number
  /** 操作人：入群=邀请人，移除=操作人 */
  operator: NoticeUser
  /** 涉及成员：入群=被邀请加入的成员，移除=被移除的成员 */
  members: NoticeUser[]
}

/**
 * 聊天框里的一条消息气泡（UI 层视图模型）。
 * 由本地消息队列记录（StoredMessage）或发送时即时构建，映射成展示用结构。
 */
export interface Message {
  id: number
  /** 后端消息 ID（AbstractMessage.id），用于与 ACK 重发表关联，标记发送失败 */
  backendId?: string
  /** 服务端分配的序列号，用于会话内按服务端顺序排序；自己发出、ACK 未回时暂无（pending） */
  seq?: number
  fromMe: boolean
  /** 发送者 id：构建引用快照、群内解析发送者昵称用（本人发出时为当前登录用户 id） */
  sndId?: string
  /** 业务消息类型（MessageType）：判断能否被引用（语音/红包不可引用）、构建引用快照用 */
  type?: number
  text: string
  /** 图片消息：文件 url（kind === 'image' 时有效） */
  imageUrl?: string
  /** 图片消息：宽（像素） */
  imageWidth?: number
  /** 图片消息：高（像素） */
  imageHeight?: number
  /** 视频消息：文件 url（kind === 'video' 时有效） */
  videoUrl?: string
  /** 通知消息：入群通知数据（kind === 'notice' 时有效），气泡据此居中展示 */
  notice?: NoticeInfo
  time: string
  kind?: MessageKind
  status?: 'sent' | 'read' | 'failed'
  /**
   * 文本消息 @提及：结构化提及列表（name 为发送时刻昵称快照，渲染兜底用）。
   * text 里对应位置是 {@userId} 占位符，渲染时按最新群昵称优先、快照兜底。
   */
  mentions?: LinkMention[]
  /** 文本消息是否 @全体（true 时 text 里用 {@all} 占位） */
  mentionAll?: boolean
  /**
   * 引用消息：本条消息引用了别的消息时才有（含后端下发的内容快照）。
   * 气泡上方展示引用条，点击按 quote.seq + quote.chatId 跳转定位到原消息。
   */
  quote?: MessageQuote
}
