import { EventType } from '@/enum/EventType'
import { MessageType } from '@/enum/MessageType'
import { bodyToJson, encodePackJson } from '@/tcp/protocol'
import { tcpClient } from '@/tcp/client'
import { appendMessage, type StoredMessage } from '@/tcp/messageStore'
import { patchSession } from '@/tcp/sessionStore'
import { AbstractMessage } from '@/model/message'
import {
  extractImage,
  extractMentions,
  extractNotice,
  extractQuote,
  extractText,
  extractVideo,
  formatTime,
  kindOfType,
  mergeAtList,
  nextMsgId,
  noticeLinesOf,
  renderMentionText,
  summaryOf,
  toUiMessage,
  unreadOf,
} from '@/utils/chat'
import { fillSeqGap } from './fillSeqGap'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 单聊消息（EventType.DEFAULT_MESSAGE）处理器。
 *
 * 收到后端转发的单聊消息后：
 *  1. 立即回 ACK 告知送达；
 *  2. 按 chatId 归属会话，写进本地消息队列（IndexedDB，主键去重）；
 *  3. 已 hydrate 的会话同步插入聊天框气泡；
 *  4. 更新会话最新/已读位点与未读数，落本地会话表；
 *  5. 会话栏重排序、当前会话滚动到底。
 */
export class LinkDefaultMessageEventHandler implements LinkEventHandler {
  readonly eventType: EventType = EventType.DEFAULT_MESSAGE

  /** 日志前缀，子类（群聊）可覆盖以区分来源 */
  protected readonly logTag: string = 'DEFAULT_MESSAGE'

  /** 是否收到后回 ACK。单聊需要可靠送达确认；群聊由后端扇出、不回 ACK，子类置 false */
  protected readonly replyAck: boolean = true

  /** 会话类型：单聊=1，群聊=2（补洞请求用，子类群聊覆盖为 2） */
  protected readonly sessionType: number = 1

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    const msg = bodyToJson<AbstractMessage>(body)
    if (!msg) return
    console.log(`[${this.logTag}] 收到后端消息：`, msg, 'type=', msg.type, 'data=', msg.data)

    // 通知消息（NOTICE_MESSAGE）后端不下发 id（GroupMessageInfo 只有 chatId/seq/data/type），
    // 用 chatId + seq 合成稳定的本地主键，既能通过下面的 id 校验，又能在 IndexedDB 去重。
    // 其余消息照旧用后端 id，没有 id 的非通知消息仍然丢弃。
    if (!msg.id) {
      if (msg.type === MessageType.NOTICE_MESSAGE) {
        msg.id = `notice:${msg.chatId}:${msg.seq}`
      } else {
        return
      }
    }

    // 收到即回 ACK（EventType.ACK，body 为 LinkAck { id }），告知后端该消息已送达
    if (this.replyAck) {
      tcpClient.sendBinary(encodePackJson(EventType.ACK, { id: msg.id }))
      console.log(`[${this.logTag}] 已回 ACK：` + msg.id)
    }

    const myId = ctx.getMyId()
    const fromMe = !!myId && msg.sndId === myId

    // 按会话 ID（chatId）归属到对应会话；找不到则忽略，等会话列表刷新后历史会再被 hydrate
    const conv = ctx.conversations.find((c) => c.chatId === msg.chatId)
    if (!conv) {
      console.warn('[单聊推送] 未找到对应会话(chatId)，忽略：', msg.chatId)
      return
    }

    // 0. seq 补洞：收到的消息 seq 与本地会话最新 seq 出现空洞（中间漏了消息）时，
    //    先把缺失的中间消息补齐，再处理当前消息，保证本地消息连续、顺序正确。
    //    seq===当前消息的那条交给下面主流程入库/展示/推进位点，这里只补中间，避免重复。
    await fillSeqGap(conv, msg.seq, this.sessionType, ctx, this.logTag)

    // 1. 先写进消息队列（IndexedDB）；主键去重，重复推送返回 false
    const kind = kindOfType(msg.type)
    const text = extractText(msg.type, msg.data)
    const img = extractImage(msg.type, msg.data)
    const video = extractVideo(msg.type, msg.data)
    const notice = extractNotice(msg.type, msg.data)
    const { mentions, mentionAll } = extractMentions(msg.type, msg.data)
    const quote = extractQuote(msg.quote)
    const record: StoredMessage = {
      id: msg.id,
      chatId: msg.chatId,
      seq: msg.seq,
      type: msg.type,
      sndId: msg.sndId,
      rcvId: msg.rcvId,
      state: msg.state,
      kind,
      text,
      imageUrl: img.url,
      imageWidth: img.width,
      imageHeight: img.height,
      videoUrl: video.url,
      notice,
      mentions,
      mentionAll,
      quote,
      timestamp: msg.timestamp,
      fromMe,
    }
    const isNew = await appendMessage(record)
    if (!isNew) return // 已处理过的重复消息，不再展示/累加未读

    // 2. 聊天框展示（仅当该会话已 hydrate；未打开过的会话等首次打开再统一加载）
    if (ctx.hydratedChats.has(conv.chatId)) {
      conv.messages.push(toUiMessage(record, nextMsgId(conv)))
    }
    // 列表摘要：通知消息按当前用户视角生成（加入/移除文案）；文本消息把 {@uid}/{@all}
    // 占位符还原成 @昵称（前端本地兜底，后端摘要也会还原）；其余类型用通用摘要。
    let summary: string
    if (msg.type === MessageType.NOTICE_MESSAGE) {
      const lines = noticeLinesOf(notice, myId)
      summary = lines[0] ? (lines.length > 1 ? lines[0] + ' 等' : lines[0]) : text
    } else if (msg.type === MessageType.TEXT_MESSAGE) {
      summary = renderMentionText(text, { snapshots: mentions })
    } else {
      summary = summaryOf(kind, text)
    }
    conv.lastMsg = summary
    conv.lastMsgType = msg.type
    conv.time = formatTime(msg.timestamp)

    // 群聊列表摘要要展示「发送人昵称:内容」：记录最后一条消息的发送者昵称、是否本人、是否含 @。
    // 群 + 非本人 + 非 @消息 时，ConversationList 才在摘要前拼「昵称:」。
    const hasMention = mentions.length > 0 || mentionAll
    const sndName = conv.isGroup && !fromMe ? ctx.resolveMemberName(conv.id, msg.sndId) : undefined
    conv.lastMsgSndName = sndName
    conv.lastMsgFromMe = fromMe
    conv.lastMsgHasMention = hasMention

    // 3. 会话最新 seq 更新为服务端推送来的 seq；当前正在看的会话、或自己多端回显的消息，
    //    同步推进已读位点（自己发的不计未读）。未读数 = 最新 seq - 已读 seq（owner 私有）。
    const isActive = ctx.activeId === conv.id
    conv.lastMsgSeq = Math.max(conv.lastMsgSeq, msg.seq)
    if (isActive || fromMe) {
      conv.lastReadSeq = conv.lastMsgSeq
    }
    conv.unread = unreadOf(conv.lastMsgSeq, conv.lastReadSeq)
    conv.lastMsgTime = msg.timestamp
    // 被 @我 且不在该会话内、非本人发：把该消息 seq 追加进未读 @我 列表（去重、升序、≤10）。
    // 正在看该会话（视为已读）/ 自己发的不追加。这是实时兜底，后端 atList 由会话列表接口权威给出。
    // 是否 @我 优先信任后端下发的 atMe；缺省时前端用消息自带的 mentions/mentionAll 本地兜底判断
    // （@所有人 或 mentions 命中自己），避免后端未回填 atMe 时本地 atList 一直为空。
    const mentionedMe = mentionAll || (!!myId && mentions.some((m) => m.userId === myId))
    const atMe = (!!msg.atMe || mentionedMe) && !isActive && !fromMe
    if (atMe) conv.atList = mergeAtList(conv.atList, [msg.seq])

    // 4. 落本地会话表（IndexedDB），保证刷新后未读/位点/摘要/@我列表/发送者元信息一致
    void patchSession(conv.chatId, {
      lastMsgSeq: conv.lastMsgSeq,
      lastReadSeq: conv.lastReadSeq,
      unreadCount: conv.unread,
      lastMsgSummary: summary,
      lastMsgType: msg.type,
      lastMsgTime: msg.timestamp,
      lastMsgSndName: sndName,
      lastMsgFromMe: fromMe,
      lastMsgHasMention: hasMention,
      ...(atMe ? { atList: conv.atList } : {}),
    })

    // 5. 最新消息时间变了，会话栏需重新排序（置顶优先、其次时间倒序）
    ctx.sortConversations()

    // 6. 当前正看着这个会话，已在上面把已读位点推进到最新；不在此处上报后端，
    //    已读位点的后端同步交给「进入/离开会话」与「关闭浏览器/登出」时统一上报。
    if (isActive) ctx.scrollToBottom()
  }
}
