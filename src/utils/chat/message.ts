import { MessageType } from '@/enum/MessageType'
import type { Conversation, MessageKind, MessageQuote, NoticeInfo, NoticeUser } from '@/entity'

/** 生成消息唯一 id（时间戳 + 随机后缀） */
export function genMessageId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

/** 会话内下一条消息的本地自增 id */
export function nextMsgId(conv: Conversation): number {
  const last = conv.messages[conv.messages.length - 1]
  return last ? last.id + 1 : 1
}

/**
 * 按服务端 seq 升序排列会话内气泡（稳定排序）。
 * 自己发出、ACK 未回的消息暂无 seq（pending），统一排到最后（视为最新），
 * 多条 pending 之间保持插入先后顺序。补洞后调用以纠正气泡顺序。
 */
export function sortMessagesBySeq(conv: Conversation): void {
  conv.messages.sort((a, b) => (a.seq ?? Number.MAX_SAFE_INTEGER) - (b.seq ?? Number.MAX_SAFE_INTEGER))
}

/** 会话列表展示用的最后一条消息摘要（与气泡 kind 对应） */
export function summaryOf(kind: MessageKind | undefined, text: string): string {
  return kind === 'image'
    ? '[图片]'
    : kind === 'video'
      ? '[视频]'
      : kind === 'file'
        ? '[文件] ' + text
        : text
}

/** 根据业务消息类型（MessageType）映射成展示用 kind */
export function kindOfType(type: number): MessageKind {
  return type === MessageType.IMAGE_MESSAGE
    ? 'image'
    : type === MessageType.VIDEO_MESSAGE
      ? 'video'
      : type === MessageType.NOTICE_MESSAGE
        ? 'notice'
        : 'text'
}

/**
 * 把消息 data 体规整成对象：后端正常返回对象，但个别情况下可能是 JSON 字符串，
 * 统一在这里兜底解析，避免下游 extractText/extractImage/extractVideo 取不到字段。
 */
export function normalizeData(data: unknown): Record<string, unknown> {
  if (typeof data === 'string') {
    try {
      return JSON.parse(data) as Record<string, unknown>
    } catch {
      return {}
    }
  }
  return (data ?? {}) as Record<string, unknown>
}

/**
 * 解开通知消息的真实业务体。
 * 后端 NoticeData 外层只有 { chatId, data }，真正的 JoinGroupNoticeData
 * （含 inviter/joinUser/text）在嵌套的 data 字段里。这里向下钻取，找到带业务字段的那层；
 * 若后端日后直接把字段放在外层也能兼容。
 */
function noticePayload(data: unknown): Record<string, unknown> {
  let d = normalizeData(data)
  const hasFields = (o: Record<string, unknown>) =>
    'inviter' in o || 'joinUser' in o || 'joinUsers' in o || 'text' in o
  // 最多下钻几层，避免脏数据导致死循环
  for (let i = 0; i < 5 && !hasFields(d) && d.data != null; i++) {
    d = normalizeData(d.data)
  }
  return d
}

/** 从消息数据体里提取展示用的文本（与发送侧 sendToBackend 的约定对应） */
export function extractText(type: number, data: unknown): string {
  // 通知类：取真实业务体里的 text（NoticeData → JoinGroupNoticeData.text）
  if (type === MessageType.NOTICE_MESSAGE) {
    const n = noticePayload(data)
    return typeof n.text === 'string' ? n.text : ''
  }
  const d = normalizeData(data)
  // 文本类：data.content
  if (typeof d.content === 'string' && d.content) return d.content
  // 其余类型按 MessageType 给占位文案
  switch (type) {
    case MessageType.IMAGE_MESSAGE:
      return '[图片]'
    case MessageType.VIDEO_MESSAGE:
      return '[视频]'
    case MessageType.VOICE_MESSAGE:
      return '[语音]'
    case MessageType.RED_PACK_MESSAGE:
      return '[红包]'
    default:
      return typeof d.content === 'string' ? d.content : ''
  }
}

/** 从图片消息 data 体（LinkImageData）提取 url / 宽 / 高，非图片返回空 */
export function extractImage(
  type: number,
  data: unknown,
): { url?: string; width?: number; height?: number } {
  if (type !== MessageType.IMAGE_MESSAGE) return {}
  const d = normalizeData(data)
  return {
    url: typeof d.url === 'string' ? d.url : undefined,
    width: typeof d.width === 'number' ? d.width : undefined,
    height: typeof d.height === 'number' ? d.height : undefined,
  }
}

/** 从视频消息 data 体（LinkVideoData）提取 url，非视频返回空 */
export function extractVideo(type: number, data: unknown): { url?: string } {
  if (type !== MessageType.VIDEO_MESSAGE) return {}
  const d = normalizeData(data)
  return { url: typeof d.url === 'string' ? d.url : undefined }
}

/**
 * 不允许被引用的消息类型：语音（1004）、红包（1005）以及后端约定的转账等。
 * 这些类型的气泡不展示「引用」入口（后端也会校验，前端先拦一道体验更好）。
 */
const NON_QUOTABLE_TYPES = new Set<number>([
  MessageType.VOICE_MESSAGE,
  MessageType.RED_PACK_MESSAGE,
])

/** 某业务消息类型是否允许被引用（通知消息不可引用，语音/红包/转账不可引用） */
export function isQuotableType(type: number | undefined): boolean {
  if (type == null) return false
  if (type === MessageType.NOTICE_MESSAGE) return false
  return !NON_QUOTABLE_TYPES.has(type)
}

/**
 * 从消息体的 quote 字段提取引用快照（引用别的消息时才有，否则返回 undefined）。
 * quote 是消息顶层字段（与 data 平级），内容快照（sndName/summary/thumbUrl）由后端算好，
 * 前端直接展示，不再解析原消息 data。thumbUrl 仅图片/视频引用时有。
 */
export function extractQuote(quote: unknown): MessageQuote | undefined {
  if (!quote || typeof quote !== 'object') return undefined
  const q = quote as Record<string, unknown>
  const msgId = typeof q.msgId === 'string' ? q.msgId : q.msgId != null ? String(q.msgId) : ''
  const seq = typeof q.seq === 'number' ? q.seq : Number(q.seq)
  // 缺少定位关键字段（msgId / seq）视为无效引用，忽略
  if (!msgId || !Number.isFinite(seq)) return undefined
  const thumbUrl = typeof q.thumbUrl === 'string' && q.thumbUrl ? q.thumbUrl : undefined
  return {
    msgId,
    seq,
    chatId: typeof q.chatId === 'string' ? q.chatId : '',
    sndId: typeof q.sndId === 'string' ? q.sndId : q.sndId != null ? String(q.sndId) : '',
    sndName: typeof q.sndName === 'string' ? q.sndName : '',
    type: typeof q.type === 'number' ? q.type : Number(q.type) || 0,
    summary: typeof q.summary === 'string' ? q.summary : '',
    thumbUrl,
  }
}

/** 把任意来源的对象规整成 NoticeUser（缺字段兜底空串） */
function toNoticeUser(v: unknown): NoticeUser {
  const o = (v ?? {}) as Record<string, unknown>
  return {
    id: typeof o.id === 'string' ? o.id : '',
    name: typeof o.name === 'string' ? o.name : '',
  }
}

/** 通知子类型：加入群聊 / 移除群成员（对应后端 JoinGroup/RemoveGroupNoticeData.type） */
export const NOTICE_JOIN = 1
export const NOTICE_REMOVE = 2

/** 把任意来源规整成 NoticeUser 数组（单对象/数组/缺省都兼容） */
function toNoticeUsers(v: unknown): NoticeUser[] {
  if (Array.isArray(v)) return v.map(toNoticeUser)
  return v ? [toNoticeUser(v)] : []
}

/**
 * 从通知消息 data 体提取通知数据，非通知返回 undefined。归一成通用结构：
 *  - 入群（type=1，JoinGroupNoticeData）：operator=inviter，members=joinUsers；
 *  - 移除（type=2，RemoveGroupNoticeData）：operator=operationUser，members=removeUsers。
 * 字段名按两种结构兼容取值，type 缺省按入群（1）处理。
 */
export function extractNotice(type: number, data: unknown): NoticeInfo | undefined {
  if (type !== MessageType.NOTICE_MESSAGE) return undefined
  const d = noticePayload(data)
  const subType = typeof d.type === 'number' ? d.type : NOTICE_JOIN
  if (subType === NOTICE_REMOVE) {
    return {
      type: NOTICE_REMOVE,
      operator: toNoticeUser(d.operationUser),
      members: toNoticeUsers(d.removeUsers),
    }
  }
  return {
    type: NOTICE_JOIN,
    operator: toNoticeUser(d.inviter),
    members: toNoticeUsers(d.joinUser ?? d.joinUsers),
  }
}

/**
 * 按当前用户视角 + 通知类型，渲染展示文案（可能多行）。供气泡与会话列表摘要共用。
 *
 * 入群（type=1）：
 *  - 我是邀请人：每个成员一行「您邀请了{成员}加入群聊」；
 *  - 我是被邀请成员：单行「{邀请人}邀请了您加入群聊」；
 *  - 旁观者：每个成员一行「{邀请人}邀请了{成员}加入群聊」。
 * 移除（type=2）：
 *  - 我是操作人：每个成员一行「您将{成员}移除群聊」；
 *  - 我是被移除成员：单行「您已被{操作人}移除群聊」；
 *  - 旁观者：每个成员一行「{操作人}将{成员}移除群聊」。
 */
export function noticeLinesOf(notice: NoticeInfo | undefined, myId: string): string[] {
  if (!notice) return []
  // 兼容旧结构（inviter/joinUsers）：旧消息入库时是旧字段名，这里归一兜底
  const legacy = notice as unknown as { inviter?: NoticeUser; joinUsers?: NoticeUser[] }
  const operator = notice.operator ?? legacy.inviter ?? { id: '', name: '' }
  const members = notice.members ?? legacy.joinUsers ?? []
  const opName = operator.name ?? ''
  const iAmOperator = !!operator.id && operator.id === myId
  const iAmMember = members.some((u) => u.id === myId)

  if (notice.type === NOTICE_REMOVE) {
    if (iAmOperator) return members.map((u) => `您将${u.name}移除群聊`)
    if (iAmMember) return [`您已被${opName}移除群聊`]
    return members.map((u) => `${opName}将${u.name}移除群聊`)
  }

  // 默认按入群处理
  if (iAmOperator) return members.map((u) => `您邀请了${u.name}加入群聊`)
  if (iAmMember) return [`${opName}邀请了您加入群聊`]
  return members.map((u) => `${opName}邀请了${u.name}加入群聊`)
}

/**
 * 会话列表用的通知摘要：把多行通知文案合并成一行（取首行，多条时省略号兜底）。
 * lastMsgType === NOTICE_MESSAGE 时，lastMsgSummary 是通知 data 的 JSON 串。
 */
export function noticeSummaryOf(summary: string, myId: string): string {
  const notice = extractNotice(MessageType.NOTICE_MESSAGE, summary)
  const lines = noticeLinesOf(notice, myId)
  const first = lines[0]
  if (!first) return ''
  return lines.length > 1 ? first + ' 等' : first
}

/** 读取图片文件的原始宽高（用于图片消息 width/height） */
export function readImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    const im = new Image()
    im.onload = () => resolve({ width: im.naturalWidth, height: im.naturalHeight })
    im.onerror = () => resolve({ width: 0, height: 0 })
    im.src = url
  })
}
