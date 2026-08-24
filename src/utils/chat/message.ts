import { MessageType } from '@/enum/MessageType'
import { RtcCallStatus, RtcMediaType } from '@/model/entity/LinkRTCCall'
import { RedPackStatus } from '@/model/data'
import type {
  Conversation,
  MessageKind,
  MessageQuote,
  NoticeInfo,
  NoticeUser,
  RedPackInfo,
  RtcCallInfo,
} from '@/entity'

/** 取 size 字节密码学随机数；非安全上下文（crypto 缺失）退回 Math.random */
function randomBytes(size: number): Uint8Array {
  const bytes = new Uint8Array(size)
  const c = globalThis.crypto
  if (typeof c?.getRandomValues === 'function') {
    c.getRandomValues(bytes)
  } else {
    for (let i = 0; i < size; i++) bytes[i] = Math.floor(Math.random() * 256)
  }
  return bytes
}

/** 数值转定长小写十六进制 */
function toHex(n: number, width: number): string {
  return n.toString(16).padStart(width, '0')
}

/**
 * 每个页面会话固定的 5 字节随机值，对应 ObjectId 规范里的 per-process random value。
 * 同一用户开多个标签页时靠它区分，避免两边同秒同计数器撞 id。
 */
const PROCESS_UNIQUE = randomBytes(5)

/** 3 字节计数器，随机起点、溢出回绕：保证同一秒内连发多条也不重复 */
let objectIdCounter = randomBytes(3).reduce((acc, b) => (acc << 8) | b, 0) & 0xffffff

/**
 * 生成消息唯一 id，格式为 **MongoDB ObjectId 的 24 位小写十六进制串**
 * （如 `68ab1f3c9d4e5a6b7c8d9e0f`），TS 侧仍是 string，后端可直接
 * `new ObjectId(id)` 解析。
 *
 * 必须是这个格式：AbstractMessage.id / AIBotMessageDTO.id 声明的虽是 String，
 * 但落库实体带 `@Id`，只有 24 位十六进制才能被 Spring Data 存成真正的 ObjectId；
 * 后端若把该串转成 `org.bson.types.ObjectId`，非法串会直接抛异常。
 *
 * 按 ObjectId 规范拼接：4 字节秒级时间戳 + 5 字节进程随机值 + 3 字节自增计数器。
 * 时间戳在前保证 id 天然按时间有序。
 */
export function genMessageId(): string {
  const timestamp = Math.floor(Date.now() / 1000) >>> 0
  objectIdCounter = (objectIdCounter + 1) & 0xffffff

  let hex = toHex(timestamp, 8)
  for (const byte of PROCESS_UNIQUE) hex += toHex(byte, 2)
  return hex + toHex(objectIdCounter, 6)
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
        : kind === 'redpack'
          ? '[红包]'
          : text
}

/** 根据业务消息类型（MessageType）映射成展示用 kind */
export function kindOfType(type: number): MessageKind {
  return type === MessageType.IMAGE_MESSAGE
    ? 'image'
    : type === MessageType.VIDEO_MESSAGE
      ? 'video'
      : type === MessageType.FILE_MESSAGE
        ? 'file'
        : type === MessageType.NOTICE_MESSAGE
          ? 'notice'
          : type === MessageType.SYSTEM_MESSAGE
            ? 'system'
            : type === MessageType.RTC_CALL_MESSAGE
              ? 'rtc'
              : type === MessageType.RED_PACK_MESSAGE
                ? 'redpack'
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
  console.log('[noticePayload] 原始数据:', data)
  let d = normalizeData(data)
  console.log('[noticePayload] normalizeData 后:', d)

  // NoticeData 结构：{ type, chatId, text, data }
  // type 在外层，data 中是子类的具体字段
  // 如果当前层级有 type 字段，说明已经是 NoticeData 了，直接返回
  if ('type' in d && typeof d.type === 'number') {
    console.log('[noticePayload] 找到 NoticeData，type:', d.type)
    return d
  }

  // 否则继续下钻查找
  for (let i = 0; i < 5 && d.data != null; i++) {
    console.log(`[noticePayload] 下钻第 ${i + 1} 层:`, d.data)
    d = normalizeData(d.data)
    if ('type' in d && typeof d.type === 'number') {
      console.log('[noticePayload] 找到 NoticeData，type:', d.type)
      break
    }
  }

  console.log('[noticePayload] 最终结果:', d)
  return d
}

/** 从消息数据体里提取展示用的文本（与发送侧 sendToBackend 的约定对应） */
export function extractText(type: number, data: unknown): string {
  // 通知类：取真实业务体里的 text（NoticeData → JoinGroupNoticeData.text）
  if (type === MessageType.NOTICE_MESSAGE) {
    const n = noticePayload(data)
    return typeof n.text === 'string' ? n.text : ''
  }
  // 通话记录：按 mediaType + status（+ 时长）拼文案，如「[语音通话] 未接通」
  if (type === MessageType.RTC_CALL_MESSAGE) {
    return rtcSummaryOf(extractRtcCall(type, data))
  }
  const d = normalizeData(data)
  // 文本类：data.content
  if (typeof d.content === 'string' && d.content) return d.content
  // 文件类：data.fileName
  if (type === MessageType.FILE_MESSAGE) {
    return typeof d.fileName === 'string' ? d.fileName : '[文件]'
  }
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

/** 从文件消息 data 体（LinkFileData）提取文件信息，非文件返回空 */
export function extractFile(
  type: number,
  data: unknown,
): { url?: string; fileName?: string; suffix?: string; size?: number } {
  if (type !== MessageType.FILE_MESSAGE) return {}
  const d = normalizeData(data)
  return {
    url: typeof d.url === 'string' ? d.url : undefined,
    fileName: typeof d.fileName === 'string' ? d.fileName : undefined,
    suffix: typeof d.suffix === 'string' ? d.suffix : undefined,
    size: typeof d.size === 'number' ? d.size : undefined,
  }
}

/**
 * 从红包消息 data 体（RedPackData）提取封面数据，非红包返回 undefined。
 *
 * <p>消息的 data 包含完整的红包信息：静态快照 + 动态字段（remainAmount、remainCount、status、claimantIds）。
 * <p>前端直接从 message.data 渲染红包，不再查询红包表。
 */
export function extractRedPack(type: number, data: unknown): RedPackInfo | undefined {
  if (type !== MessageType.RED_PACK_MESSAGE) return undefined
  const d = normalizeData(data)
  const num = (v: unknown): number => {
    const n = typeof v === 'number' ? v : Number(v)
    return Number.isFinite(n) ? n : 0
  }
  const arr = (v: unknown): string[] => {
    return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []
  }
  return {
    packetId: typeof d.id === 'string' ? d.id : d.id != null ? String(d.id) : '',
    // totalAmount 和 remainAmount 是后端 BigDecimal，序列化后可能是数字也可能是字符串
    totalAmount: num(d.totalAmount ?? d.amount),
    remainAmount: num(d.remainAmount),
    remainCount: num(d.remainCount),
    status: num(d.status),
    blessing: typeof d.blessing === 'string' ? d.blessing : '',
    totalCount: num(d.totalCount),
    claimantIds: arr(d.claimantIds),
  }
}

/**
 * 我是否已领过这个红包。
 *
 * claimantIds 由后端在每次抢红包时 addToSet 维护，并随抢红包系统消息同步到端上；
 * 老记录没有这个字段，一律按「没领过」处理（点开后仍以 get-red-packet 为准）。
 */
export function isRedPackGrabbedBy(info: RedPackInfo | undefined, myId: string): boolean {
  if (!info || !myId) return false
  return !!info.claimantIds?.includes(myId)
}

/**
 * 红包封面的状态文案：
 *  - 我已领过   → 「已领取」（优先于下面所有状态：我这份已到手，才是我最关心的事）
 *  - 进行中(0) → 「领取红包」（未领完，点开可领）
 *  - 已抢完(1) → 「已被领完」
 *  - 已过期(2) → 「已过期」（未领取部分已退回发送方）
 */
export function redPackStatusText(status: number | undefined, grabbed = false): string {
  if (grabbed) return '已领取'
  switch (status) {
    case RedPackStatus.FINISHED:
      return '已被领完'
    case RedPackStatus.EXPIRED:
      return '已过期'
    case RedPackStatus.ONGOING:
    default:
      return '领取红包'
  }
}

/** 红包是否还能领（进行中）。已抢完 / 已过期只能看详情 */
export function isRedPackOngoing(status: number | undefined): boolean {
  return (status ?? RedPackStatus.ONGOING) === RedPackStatus.ONGOING
}

/**
 * 我点这个红包该不该弹「开」的封面：别人发的 + 红包进行中 + 我还没领过。
 * 三者缺一就直接进详情态。能不能领最终仍由后端裁定，这里只决定先开哪一屏。
 */
export function canGrabRedPack(
  info: RedPackInfo | undefined,
  myId: string,
  fromMe: boolean,
): boolean {
  if (!info || fromMe) return false
  return isRedPackOngoing(info.status) && !isRedPackGrabbedBy(info, myId)
}

/**
 * 会话列表用的红包摘要，如「[红包] 恭喜发财」。无祝福语时只出「[红包]」。
 */
export function redPackSummaryOf(info: RedPackInfo | undefined): string {
  const blessing = info?.blessing?.trim()
  return blessing ? `[红包] ${blessing}` : '[红包]'
}

/**
 * 会话列表摘要：后端把 RED_PACK_MESSAGE 的 lastMsgSummary 下发为 data 的 JSON 串时，
 * 解析成「[红包] 恭喜发财」（与通知/通话记录的 *SummaryOfRaw 同理）；
 * 若下发的已是现成文案（非 JSON），原样返回，空摘要兜底成「[红包]」。
 */
export function redPackSummaryOfRaw(summary: string): string {
  const raw = (summary ?? '').trim()
  if (!raw.startsWith('{')) return raw || '[红包]'
  return redPackSummaryOf(extractRedPack(MessageType.RED_PACK_MESSAGE, raw))
}

/**
 * 从通话记录消息 data 体（LinkRtcCallData）提取展示数据，非通话记录返回 undefined。
 * status=挂断（2）且两端时间戳齐全时，用 endTime - startTime 算出通话秒数（duration）。
 */
export function extractRtcCall(type: number, data: unknown): RtcCallInfo | undefined {
  if (type !== MessageType.RTC_CALL_MESSAGE) return undefined
  const d = normalizeData(data)
  const num = (v: unknown): number => {
    const n = typeof v === 'number' ? v : Number(v)
    return Number.isFinite(n) ? n : 0
  }
  const startTime = num(d.startTime)
  const endTime = num(d.endTime)
  const status = num(d.status)
  const info: RtcCallInfo = {
    mediaType: num(d.mediaType),
    status,
    startTime,
    endTime,
  }
  // 通话时长只在状态为 3 (CALL_ENDED) 且两端时间戳齐全、结束不早于开始时才有意义
  if (status === 3 && startTime > 0 && endTime >= startTime) {
    info.duration = Math.floor((endTime - startTime) / 1000)
  }
  return info
}

/**
 * 通话时长格式化：满 1 小时输出 HH:mm:ss，不满 1 小时只输出 mm:ss。
 * 负数/非法值按 0 处理（00:00）。
 */
export function formatCallDuration(seconds: number | undefined): string {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${pad(h)}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

/**
 * 通话记录的媒体类型文案：语音通话 / 视频通话
 * 后端 mediaType: 1=语音通话, 2=视频通话
 */
export function rtcMediaLabel(mediaType: number | undefined): string {
  return mediaType === 2 ? '视频通话' : '语音通话'
}

/**
 * 通话记录气泡的状态文案：
 *  - 未接通(0)  → 「未接通」
 *  - 已接通(1)  → 「通话中」（通话尚未结束时的中间态）
 *  - 挂断(2)    → 「通话时长 mm:ss / HH:mm:ss」（无有效时长时退化为「通话结束」）
 *  - 拒绝(3)    → 「已拒绝」
 *  - 已取消(4)  → 「已取消」（主叫在对方接听前主动取消）
 *  - 未接听(5)  → 「未接听」（主叫呼叫超时自动取消）
 */
/**
 * 通话记录气泡展示文案。
 *
 * 后端 TrtcCallStatusCode 映射：
 *  0 = NO_ANSWER (未接通)
 *  1 = CANCEL (主动取消)
 *  2 = REJECT (被动拒绝)
 *  3 = CALL_ENDED (挂断，通话结束) - 展示通话时长
 */
export function rtcTextOf(rtc: RtcCallInfo | undefined): string {
  if (!rtc) return ''
    console.log("rtc:",rtc)
  switch (rtc.status) {

    case 0: // NO_ANSWER
      return '未接通'
    case 1: // CANCEL
      return '已取消'
    case 2: // REJECT
      return '对方已拒绝'
    case 3: // CALL_ENDED
      // 计算通话时长：endTime - startTime
      if (rtc.startTime && rtc.endTime) {
        const durationMs = rtc.endTime - rtc.startTime
        const durationSec = Math.floor(durationMs / 1000)
        return `通话时长 ${formatCallDuration(durationSec)}`
      }
      return '通话结束'
    default:
      return ''
  }
}

/** 会话列表用的通话记录摘要，如「[语音通话] 未接通」 */
export function rtcSummaryOf(rtc: RtcCallInfo | undefined): string {
  if (!rtc) return '[通话]'

    return `[${rtcMediaLabel(rtc.mediaType)}] ${rtcTextOf(rtc)}`.trim()
}

/**
 * 会话列表摘要：后端把 RTC_CALL_MESSAGE 的 lastMsgSummary 下发为 data 的 JSON 串时，
 * 解析成「[语音通话] 未接通」这类展示文案（与通知消息的 noticeSummaryOf 同理）；
 * 若后端直接下发的是现成文案（非 JSON），原样返回，避免被解析成默认的「未接通」。
 */
export function rtcSummaryOfRaw(summary: string): string {
  const raw = (summary ?? '').trim()
  if (!raw.startsWith('{')) return raw
  return rtcSummaryOf(extractRtcCall(MessageType.RTC_CALL_MESSAGE, raw))
}

/**
 * 不允许被引用的消息类型：语音（1004）、红包（1005）、通话记录（1007）
 * 以及后端约定的转账等。
 * 这些类型的气泡不展示「引用」入口（后端也会校验，前端先拦一道体验更好）。
 */
const NON_QUOTABLE_TYPES = new Set<number>([
  MessageType.VOICE_MESSAGE,
  MessageType.RED_PACK_MESSAGE,
  MessageType.RTC_CALL_MESSAGE,
])

/** 某业务消息类型是否允许被引用（通知/系统消息不可引用，语音/红包/转账不可引用） */
export function isQuotableType(type: number | undefined): boolean {
  if (type == null) return false
  if (type === MessageType.NOTICE_MESSAGE) return false
  if (type === MessageType.SYSTEM_MESSAGE) return false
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

/** 通知子类型（对应后端 Notice 各子类的 type）：默认通知 / 入群 / 移除 / 创建群 */
export const NOTICE_DEFAULT = 1
export const NOTICE_JOIN = 2
export const NOTICE_REMOVE = 3
export const NOTICE_CREATE_GROUP = 4

/** 把任意来源规整成 NoticeUser 数组（单对象/数组/缺省都兼容） */
function toNoticeUsers(v: unknown): NoticeUser[] {
  if (Array.isArray(v)) return v.map(toNoticeUser)
  return v ? [toNoticeUser(v)] : []
}

/**
 * 从通知消息 data 体提取通知数据，非通知返回 undefined。归一成通用结构：
 *  - 默认通知（type=1，DefaultNoticeData）：基础通知类型；
 *  - 入群（type=2，JoinGroupNoticeData）：operator=inviter，members=joinUsers；
 *  - 移除（type=3，RemoveGroupNoticeData）：operator=operationUser，members=removeUsers；
 *  - 创建群（type=4，CreateGroupNoticeData）：creatorId=创建者id。
 * 字段名按两种结构兼容取值，type 缺省按默认通知（1）处理。
 */
export function extractNotice(type: number, data: unknown): NoticeInfo | undefined {
  console.log('[extractNotice] 入口:', { type, MessageType_NOTICE: MessageType.NOTICE_MESSAGE, rawData: data })
  if (type !== MessageType.NOTICE_MESSAGE) return undefined
  const d = noticePayload(data)

  // NoticeData 结构：type、chatId、text 在外层，子类字段可能在外层或 d.data 中
  const subType = typeof d.type === 'number' ? d.type : NOTICE_DEFAULT
  const text = typeof d.text === 'string' ? d.text : ''
  const subData = normalizeData(d.data) // 子类数据可能在这里

  console.log('[extractNotice] 通知子类型:', {
    subType,
    text,
    d,
    subData,
  })

  if (subType === NOTICE_REMOVE) {
    return {
      type: NOTICE_REMOVE,
      operator: toNoticeUser(d.operationUser ?? subData.operationUser),
      members: toNoticeUsers(d.removeUsers ?? subData.removeUsers),
      text,
    }
  }

  if (subType === NOTICE_JOIN) {
    return {
      type: NOTICE_JOIN,
      operator: toNoticeUser(d.inviter ?? subData.inviter),
      members: toNoticeUsers(d.joinUser ?? d.joinUsers ?? subData.joinUser ?? subData.joinUsers),
      text,
    }
  }

  if (subType === NOTICE_CREATE_GROUP) {
    const creatorId = (typeof d.creatorId === 'string' ? d.creatorId :
                       typeof subData.creatorId === 'string' ? subData.creatorId : '')
    const result = {
      type: NOTICE_CREATE_GROUP,
      operator: { id: creatorId, name: '' },
      members: [],
      text,
    }
    console.log('[extractNotice] 创建群通知数据:', result)
    return result
  }

  // 默认通知（type=1）
  return {
    type: NOTICE_DEFAULT,
    text,
    operator: { id: '', name: '' },
    members: [],
  }
}

/**
 * 按当前用户视角 + 通知类型，渲染展示文案（可能多行）。供气泡与会话列表摘要共用。
 *
 * 默认通知（type=1）：
 *  - 直接显示 text 字段内容（如"您与对方已是好友，现在可以聊天了!"）。
 * 入群（type=2）：
 *  - 我是邀请人：每个成员一行「您邀请了{成员}加入群聊」；
 *  - 我是被邀请成员：单行「{邀请人}邀请了您加入群聊」；
 *  - 旁观者：每个成员一行「{邀请人}邀请了{成员}加入群聊」。
 * 移除（type=3）：
 *  - 我是操作人：每个成员一行「您将{成员}移除群聊」；
 *  - 我是被移除成员：单行「您已被{操作人}移除群聊」；
 *  - 旁观者：每个成员一行「{操作人}将{成员}移除群聊」。
 * 创建群（type=4）：
 *  - 我是创建者：「您{text}」（如"您创建了群聊"）；
 *  - 旁观者：「{创建者昵称}{text}」（如"张三创建了群聊"，需要通过 resolveNickname 查询昵称）。
 */
export function noticeLinesOf(
  notice: NoticeInfo | undefined,
  myId: string,
  resolveNickname?: (userId: string) => string | undefined,
): string[] {
  if (!notice) return []

  // 默认通知：直接返回 text 字段
  if (notice.type === NOTICE_DEFAULT) {
    return notice.text ? [notice.text] : []
  }

  // 创建群通知：creatorId + text
  if (notice.type === NOTICE_CREATE_GROUP) {
    const creatorId = notice.operator.id
    const text = notice.text || '创建了群聊'
    console.log('[noticeLinesOf] 创建群通知:', {
      creatorId,
      text,
      myId,
      isMe: creatorId === myId,
      hasResolve: !!resolveNickname,
    })
    if (creatorId === myId) {
      console.log('[noticeLinesOf] 是自己创建的，返回: 您' + text)
      return [`您${text}`]
    }
    // 查询创建者昵称
    const nickname = resolveNickname?.(creatorId)
    console.log('[noticeLinesOf] 查询昵称结果:', nickname)
    if (nickname) {
      return [`${nickname}${text}`]
    }
    // 查询不到昵称，只显示文本
    console.log('[noticeLinesOf] 查询不到昵称，只显示文本:', text)
    return [text]
  }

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

  // 入群通知（type=2）
  if (notice.type === NOTICE_JOIN) {
    if (iAmOperator) return members.map((u) => `您邀请了${u.name}加入群聊`)
    if (iAmMember) return [`${opName}邀请了您加入群聊`]
    return members.map((u) => `${opName}邀请了${u.name}加入群聊`)
  }

  return []
}

/**
 * 会话列表用的通知摘要：把多行通知文案合并成一行（取首行，多条时省略号兜底）。
 * lastMsgType === NOTICE_MESSAGE 时，lastMsgSummary 是通知 data 的 JSON 串。
 * 如果后端已经格式化好文本（兼容旧数据），直接返回原文。
 */
export function noticeSummaryOf(
  summary: string,
  myId: string,
  resolveNickname?: (userId: string) => string | undefined,
): string {
  const notice = extractNotice(MessageType.NOTICE_MESSAGE, summary)
  const lines = noticeLinesOf(notice, myId, resolveNickname)
  const first = lines[0]
  if (!first) {
    // 如果解析失败，可能是后端已经格式化好的文本，直接返回
    return typeof summary === 'string' ? summary : ''
  }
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
