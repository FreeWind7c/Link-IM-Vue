import type { StoredMessage } from '@/tcp/messageStore'
import type { StoredSession } from '@/tcp/sessionStore'
import type { LinkChatInfoVO } from '@/model/entity/LinkChatInfoVO'
import type { LinkDefaultMessageVO } from '@/model/entity/LinkDefaultMessageVO'
import type { Message } from '@/entity'
import { MessageType } from '@/enum/MessageType'
import { formatTime } from './time'
import {
  extractImage,
  extractNotice,
  extractQuote,
  extractRedPack,
  extractRtcCall,
  extractText,
  extractVideo,
  extractFile,
  kindOfType,
} from './message'
import { extractSystem } from './system'
import { extractMentions } from './mention'

/**
 * 未读数：以 lastMsgSeq - lastReadSeq 推导（owner 私有），负数归零。
 *
 * 两个位点都可能不是有效数字（后端未下发该字段 → undefined，或被 Math.max(undefined, n)
 * 污染成 NaN）。NaN 一旦进来，未读数就是 NaN，而 `v-if="conv.unread"` 判定 NaN 为假，
 * 表现就是「消息收到了、摘要也更新了，红色角标却永远不出现」。故这里统一按 0 兜底。
 */
export function unreadOf(lastMsgSeq: number, lastReadSeq: number): number {
  const last = Number.isFinite(lastMsgSeq) ? lastMsgSeq : 0
  const read = Number.isFinite(lastReadSeq) ? lastReadSeq : 0
  return Math.max(0, last - read)
}

/** 把入库的消息记录映射成 UI 气泡 */
export function toUiMessage(rec: StoredMessage, id: number): Message {
  return {
    id,
    backendId: rec.id,
    seq: rec.seq,
    fromMe: rec.fromMe,
    sndId: rec.sndId,
    type: rec.type,
    text: rec.text,
    imageUrl: rec.imageUrl,
    imageUrls: rec.imageUrls,
    imageWidth: rec.imageWidth,
    imageHeight: rec.imageHeight,
    videoUrl: rec.videoUrl,
    fileUrl: rec.fileUrl,
    fileName: rec.fileName,
    fileSuffix: rec.fileSuffix,
    fileSize: rec.fileSize,
    notice: rec.notice,
    system: rec.system,
    rtc: rec.rtc,
    redPack: rec.redPack,
    mentions: rec.mentions,
    mentionAll: rec.mentionAll,
    quote: rec.quote,
    time: formatTime(rec.timestamp),
    // 系统消息在本功能上线前是按普通文本入库的（kind='text' 且 text 为空），
    // 那些老记录会渲染成一个看不见的空气泡；这里按 type 兜底纠正成 'system'，
    // 走居中展示分支（无 system 数据时整条不占位）。其余类型仍以入库的 kind 为准
    // （'file' 没有对应的 MessageType，不能统一由 kindOfType 反推）。
    kind: rec.type === MessageType.SYSTEM_MESSAGE ? 'system' : rec.kind,
    status: rec.fromMe ? 'sent' : undefined,
  }
}

/** 把后端聊天记录（LinkDefaultMessageVO）映射成入库记录（StoredMessage） */
export function voToStored(vo: LinkDefaultMessageVO, myId: string): StoredMessage {
  const kind = kindOfType(vo.type)
  const img = extractImage(vo.type, vo.data)
  const video = extractVideo(vo.type, vo.data)
  const file = extractFile(vo.type, vo.data)
  const notice = extractNotice(vo.type, vo.data)
  const system = extractSystem(vo.type, vo.data)
  const rtc = extractRtcCall(vo.type, vo.data)
  const redPack = extractRedPack(vo.type, vo.data)
  const { mentions, mentionAll } = extractMentions(vo.type, vo.data)
  return {
    id: vo.id,
    chatId: vo.chatId,
    seq: vo.seq,
    type: vo.type,
    sndId: vo.sndId,
    rcvId: vo.rcvId,
    state: vo.state,
    kind,
    text: extractText(vo.type, vo.data),
    imageUrl: img.url,
    imageWidth: img.width,
    imageHeight: img.height,
    videoUrl: video.url,
    fileUrl: file.url,
    fileName: file.fileName,
    fileSuffix: file.suffix,
    fileSize: file.size,
    notice,
    system,
    rtc,
    redPack,
    mentions,
    mentionAll,
    quote: extractQuote(vo.quote),
    timestamp: vo.timestamp,
    fromMe: !!myId && vo.sndId === myId,
  }
}

/** 把后端会话 VO 转成本地会话表记录（字段同构，owner 取当前登录用户兜底） */
export function voToSession(c: LinkChatInfoVO, myId: string): StoredSession {
  return {
    chatId: c.chatId,
    type: c.type,
    // 会话分类：后端未下发时按普通用户会话兜底（0），不至于把普通会话误判成机器人
    category: c.category ?? 0,
    title: c.title,
    avatar: c.avatar,
    ownerId: c.ownerId || myId,
    targetId: c.targetId,
    unreadCount: c.unreadCount,
    lastReadSeq: c.lastReadSeq,
    lastMsgSeq: c.lastMsgSeq,
    lastMsgSummary: c.lastMsgSummary,
    lastMsgType: c.lastMsgType,
    lastMsgTime: c.lastMsgTime,
    showTop: c.showTop,
    silence: c.silence,
    hidden: c.hidden,
    // 后端未下发 active 时按可聊天兜底（旧数据/单聊默认 true）
    active: c.active ?? true,
    // 未读 @我 的 seq 列表（后端权威；report-session 后后端会清空）
    atList: c.atList ?? [],
  }
}

// 合并后端会话与本地已有会话：lastReadSeq / lastMsgSeq 都是单调递增的水位线，取两侧最大值。
// 这样刷新重拉时，后端滞后的 lastReadSeq（仅在离开会话时上报）不会覆盖本地已推进的已读位点，
// 避免「人还在会话内、读完后一刷新又冒出未读」。未读数由合并后的位点重新推导。
export function mergeServerSession(server: StoredSession, local?: StoredSession): StoredSession {
  if (!local) return server
  const lastMsgSeq = Math.max(server.lastMsgSeq ?? 0, local.lastMsgSeq ?? 0)
  const lastReadSeq = Math.max(server.lastReadSeq ?? 0, local.lastReadSeq ?? 0)
  // 本地有更新的消息时（实时 push 已到但 pull-chat 结果尚未反映），保留本地摘要/时间
  const useLocalSummary = (local.lastMsgSeq ?? 0) > (server.lastMsgSeq ?? 0)
  // atList：后端权威（report-session 后会清空）。仅当本地有更新消息（实时 @我 已到、
  // pull-chat 尚未反映）时，合并本地实时追加的 seq，避免丢新 @我。
  const atList = useLocalSummary
    ? mergeAtList(server.atList, local.atList)
    : server.atList ?? []
  return {
    ...server,
    lastMsgSeq,
    lastReadSeq,
    unreadCount: unreadOf(lastMsgSeq, lastReadSeq),
    lastMsgSummary: useLocalSummary ? local.lastMsgSummary : server.lastMsgSummary,
    lastMsgTime: useLocalSummary ? local.lastMsgTime : server.lastMsgTime,
    // 最后一条消息的发送者元信息是前端本地态（后端会话 VO 不下发），刷新重拉时保留本地值。
    atList,
    lastMsgSndName: local.lastMsgSndName,
    lastMsgFromMe: local.lastMsgFromMe,
    lastMsgHasMention: local.lastMsgHasMention,
  }
}

/** 合并两份 @我 seq 列表：去重、升序、最多保留最新 10 个（从旧到新） */
export function mergeAtList(a?: number[], b?: number[]): number[] {
  const merged = Array.from(new Set([...(a ?? []), ...(b ?? [])])).sort((x, y) => x - y)
  return merged.length > 10 ? merged.slice(merged.length - 10) : merged
}
