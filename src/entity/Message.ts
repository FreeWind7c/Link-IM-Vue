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
 * 用通用结构兼容多种通知：
 *  - 默认通知（DefaultNoticeData，type=1）：基础通知类型，text=通知文本；
 *  - 入群（JoinGroupNoticeData，type=2）：operator=inviter，members=joinUsers；
 *  - 移除（RemoveGroupNoticeData，type=3）：operator=operationUser，members=removeUsers；
 *  - 创建群（CreateGroupNoticeData，type=4）：operator.id=creatorId。
 * 具体措辞由气泡 / 列表按「当前用户视角 + type」在渲染时决定。
 */
export interface NoticeInfo {
  /** 通知子类型：1=默认通知，2=入群，3=移除，4=创建群 */
  type: number
  /** 操作人：入群=邀请人，移除=操作人，创建群=创建者（只有id） */
  operator: NoticeUser
  /** 涉及成员：入群=被邀请加入的成员，移除=被移除的成员，其他类型为空数组 */
  members: NoticeUser[]
  /** 通知文本：type=1 时直接显示此字段内容 */
  text?: string
}

/**
 * 系统消息的展示数据（由 SYSTEM_MESSAGE 的 data 体 SystemData 解析而来）。
 *
 * 后端一个 SystemData 派生出 N 个子类，公共字段只有 action，子类各自带业务字段
 * （抢红包为 sndId/claimantId/icon）。这里不为每个子类建一个类型，
 * 统一保留 action + 原始 payload，由 action 对应的渲染器自行取用（见 utils/chat/system.ts），
 * 新增系统消息类型时不用改这个结构。
 */
export interface SystemInfo {
  /** 系统消息动作（SystemActionKeys，int），决定用哪个渲染器出文案 */
  action: number
  /** 原始数据体：该 action 子类的全部字段，交给对应渲染器解读 */
  payload: Record<string, unknown>
}

/**
 * 通话记录的展示数据（由 RTC_CALL_MESSAGE 的 data 体解析而来）。
 * 气泡按 mediaType 选图标（语音/视频）、按 status 出文案。
 *
 * 后端 TrtcCallStatusCode：
 *  0 = NO_ANSWER (未接通)
 *  1 = CANCEL (主动取消)
 *  2 = REJECT (被动拒绝)
 *  3 = CALL_ENDED (挂断，通话结束) - 展示 endTime - startTime 计算的通话时长
 *
 * 后端 mediaType：1=语音通话，2=视频通话
 */
export interface RtcCallInfo {
  /** 媒体类型：1=语音通话 2=视频通话 */
  mediaType: number
  /** 通话状态：0=未接通 1=主动取消 2=被动拒绝 3=挂断通话结束 */
  status: number
  /** 开始时间（毫秒时间戳） */
  startTime: number
  /** 结束时间（毫秒时间戳） */
  endTime: number
  /** 通话时长（秒），deprecated - 前端直接用 endTime - startTime 计算 */
  duration?: number
}

/**
 * 红包封面的展示数据（由 RED_PACK_MESSAGE 的 data 体 RedPackData 解析而来）。
 * 封面展示祝福语 + 状态；packetId 用于点开时拉详情，totalCount 用于群聊「共 N 个」。
 * 包含完整的红包信息（静态 + 动态字段），直接从 message.data 渲染。
 */
export interface RedPackInfo {
  /** 红包 id（RedPacket 主键 hex 串），查详情的入参 */
  packetId: string
  /** 红包总金额 */
  totalAmount: number
  /** 剩余可抢金额 */
  remainAmount: number
  /** 剩余可抢份数 */
  remainCount: number
  /** 状态：0 进行中 1 已抢完 2 已过期退款 */
  status: number
  /** 祝福语 */
  blessing: string
  /** 红包总份数（单聊恒为 1） */
  totalCount: number
  /**
   * 已领取该红包的用户 id 列表。
   * 用于判断「我领过没有」，气泡据此显示「已领取」而不是「领取红包」。
   */
  claimantIds: string[]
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
  /**
   * 图片消息：同一条消息里的全部图片 url（机器人会话专用，对应 BotMediaData.urls）。
   * 普通会话一条消息一张图，不填；多于一张时气泡按九宫格铺开，imageUrl 仍是第一张。
   */
  imageUrls?: string[]
  /** 图片消息：宽（像素） */
  imageWidth?: number
  /** 图片消息：高（像素） */
  imageHeight?: number
  /** 视频消息：文件 url（kind === 'video' 时有效） */
  videoUrl?: string
  /** 文件消息：文件 url（kind === 'file' 时有效） */
  fileUrl?: string
  /** 文件消息：文件名 */
  fileName?: string
  /** 文件消息：文件后缀（如 pdf, docx, zip） */
  fileSuffix?: string
  /** 文件消息：文件大小（字节） */
  fileSize?: number
  /** 通知消息：入群通知数据（kind === 'notice' 时有效），气泡据此居中展示 */
  notice?: NoticeInfo
  /** 系统消息：action + 原始数据体（kind === 'system' 时有效），按 action 分派渲染，居中展示 */
  system?: SystemInfo
  /** 通话记录消息：语音/视频通话数据（kind === 'rtc' 时有效） */
  rtc?: RtcCallInfo
  /** 红包消息：红包封面数据（kind === 'redpack' 时有效） */
  redPack?: RedPackInfo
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
