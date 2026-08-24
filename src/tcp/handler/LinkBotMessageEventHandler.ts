import { EventType } from '@/enum/EventType'
import { MessageType } from '@/enum/MessageType'
import { bodyToJson } from '@/tcp/protocol'
import { appendMessage, type StoredMessage } from '@/tcp/messageStore'
import { patchSession } from '@/tcp/sessionStore'
import { BotMediaType } from '@/model/data'
import { BotSenderType, type AIBotMessageDTO } from '@/model/message'
import type { MessageKind } from '@/entity'
import { formatTime, nextMsgId, summaryOf, toUiMessage, unreadOf } from '@/utils/chat'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 机器人（AI）消息（EventType.BOT_MESSAGE）处理器。
 *
 * 收发同一条 action：上行是用户提问，下行是后端拿到大模型结果后回推的 AIBotMessageDTO。
 * 与单聊处理器（LinkDefaultMessageEventHandler）的差异，别直接套那套：
 *  - 消息体是 AIBotMessageDTO，不是 AbstractMessage：没有 state / quote / atMe；
 *  - 没有 type：文本还是媒体看 data.media，气泡左右看 senderType（1 用户 / 2 AI）；
 *  - 不回 ACK：ACK 是单聊的可靠送达确认，机器人回答由后端一次性下发；
 *  - 不做 seq 补洞：机器人会话一问一答，后端回推的 seq 可能为 0（未分配）。
 */
export class LinkBotMessageEventHandler implements LinkEventHandler {
  readonly eventType: EventType = EventType.BOT_MESSAGE

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    const msg = bodyToJson<AIBotMessageDTO>(body)
    if (!msg) return

    console.log(
      '[BOT_MESSAGE] 收到消息：',
      msg,
      'senderType=',
      msg.senderType,
      'data=',
      msg.data,
    )

    // 按会话 ID 归属；机器人会话没被 hydrate 时也要入库，下次打开能看到历史
    let conv = ctx.conversations.find((c) => c.chatId === msg.chatId)
    if (!conv) {
      console.warn(`[BOT_MESSAGE] 未找到对应会话(chatId=${msg.chatId})，尝试查询...`)
      await ctx.ensureConversation(msg.chatId)
      // 查询后重新查找
      conv = ctx.conversations.find((c) => c.chatId === msg.chatId)
      if (!conv) {
        console.warn(`[BOT_MESSAGE] 查询会话失败，忽略消息：chatId=${msg.chatId}`)
        return
      }
    }

    // 后端回推的这条是新建的 DTO，可能没带 id（只 setId 了 hexString 的情况除外）。
    // 缺 id 就用 chatId + timestamp 合成本地主键，保证 IndexedDB 能去重、气泡不重复。
    const id = msg.id || `bot:${msg.chatId}:${msg.timestamp}`

    // AI 的回答到了：收掉「正在思考」动画（多端同步回来的用户提问不算，别误关）
    if (msg.senderType === BotSenderType.AI) ctx.setBotThinking(conv.id, false)

    const { kind, text, mediaUrl, mediaUrls } = extractBotData(msg)
    const myId = ctx.getMyId()
    // 气泡左右：senderType 权威（1 用户 / 2 AI）；老数据没带就退回比对发送者 id
    const fromMe = msg.senderType
      ? msg.senderType === BotSenderType.USER
      : !!myId && msg.sndId === myId

    // 本地库按 MessageType 存（气泡渲染、历史记录都认这套），
    // 机器人那套 1/2 只在协议上用，入库前换算掉。
    const storedType =
      kind === 'image'
        ? MessageType.IMAGE_MESSAGE
        : kind === 'video'
          ? MessageType.VIDEO_MESSAGE
          : MessageType.TEXT_MESSAGE

    const record: StoredMessage = {
      id,
      chatId: msg.chatId,
      seq: msg.seq,
      type: storedType,
      sndId: msg.sndId,
      rcvId: msg.rcvId,
      state: 0,
      kind,
      text,
      imageUrl: kind === 'image' ? mediaUrl : undefined,
      imageUrls: kind === 'image' ? mediaUrls : undefined,
      videoUrl: kind === 'video' ? mediaUrl : undefined,
      timestamp: msg.timestamp,
      fromMe,
    }
    const isNew = await appendMessage(record)
    if (!isNew) return // 重复推送，不再展示/累加未读

    // 聊天框展示（仅当该会话已 hydrate）
    if (ctx.hydratedChats.has(conv.chatId)) {
      conv.messages.push(toUiMessage(record, nextMsgId(conv)))
    }

    const summary = summaryOf(kind, text)
    conv.lastMsgSummary = summary
    conv.lastMsgType = storedType
    conv.time = formatTime(msg.timestamp)
    conv.lastMsgTime = msg.timestamp
    conv.lastMsgSndName = undefined
    conv.lastMsgFromMe = fromMe
    conv.lastMsgHasMention = false

    // 未读：机器人回答的 seq 可能是 0（后端新建 DTO 时未分配），
    // 那种情况位点推不动，只能按条累加，否则新回答完全不冒红点。
    const isActive = ctx.activeId === conv.id
    const prevMsgSeq = Number.isFinite(conv.lastMsgSeq) ? conv.lastMsgSeq : 0
    const prevReadSeq = Number.isFinite(conv.lastReadSeq) ? conv.lastReadSeq : 0
    const seq = Number.isFinite(msg.seq) ? msg.seq : 0
    conv.lastMsgSeq = Math.max(prevMsgSeq, seq)
    conv.lastReadSeq = isActive || fromMe ? conv.lastMsgSeq : prevReadSeq
    if (isActive || fromMe) {
      conv.unread = 0
    } else if (seq > 0) {
      conv.unread = unreadOf(conv.lastMsgSeq, conv.lastReadSeq)
    } else {
      conv.unread = (Number.isFinite(conv.unread) ? conv.unread : 0) + 1
    }

    void patchSession(conv.chatId, {
      lastMsgSeq: conv.lastMsgSeq,
      lastReadSeq: conv.lastReadSeq,
      unreadCount: conv.unread,
      lastMsgSummary: summary,
      lastMsgType: storedType,
      lastMsgTime: msg.timestamp,
      lastMsgFromMe: fromMe,
      lastMsgHasMention: false,
    })

    ctx.sortConversations()
    if (isActive) ctx.scrollToBottom()
  }
}

/**
 * 从 AIBotMessageDTO 解出展示用的 kind / 文本 / 媒体地址。
 *
 * data 分上下行两种：下行（AI 回答）是 BotAnswerData，正文在 answer；
 * 上行（用户提问，多端同步时会回来）是 BotQuestionData，正文在 question，
 * 媒体地址在嵌套的 media.urls 里，media.type 决定是图片/视频/音频。
 * 消息体上已经没有 type 字段，是文本还是媒体只看 media 有没有值。
 * 音频没有对应的 MessageKind，暂按文本气泡兜底展示。
 */
function extractBotData(msg: AIBotMessageDTO): {
  kind: MessageKind
  text: string
  mediaUrl?: string
  /** 一条消息可能带多张图（media.urls 是列表），气泡按九宫格铺开 */
  mediaUrls?: string[]
} {
  const data = (msg.data ?? {}) as {
    answer?: string
    question?: string
    media?: { type?: number; urls?: string[] }
  }
  // 回答只有 answer，提问只有 question，取到哪个算哪个
  const question =
    typeof data.answer === 'string'
      ? data.answer
      : typeof data.question === 'string'
        ? data.question
        : ''

  const media = data.media
  if (!media) return { kind: 'text', text: question }

  const urls = Array.isArray(media?.urls) ? media.urls : undefined
  const url = urls?.[0]
  if (media?.type === BotMediaType.IMAGE)
    return { kind: 'image', text: question, mediaUrl: url, mediaUrls: urls }
  if (media?.type === BotMediaType.VIDEO) return { kind: 'video', text: question, mediaUrl: url }
  // 音频（BotMediaType.AUDIO）与缺 media 的异常情况：UI 暂无语音气泡，退化成文本
  return { kind: 'text', text: question || '[语音]' }
}
