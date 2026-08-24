import { EventType } from '@/enum/EventType'
import { MessageType } from '@/enum/MessageType'
import { ChatSessionCategory } from '@/enum/ChatSessionCategory'
import { bodyToJson } from '@/tcp/protocol'
import { getMessage, patchMessage } from '@/tcp/messageStore'
import { patchSession, type StoredSession } from '@/tcp/sessionStore'
import { formatTime, renderMentionText, summaryOf, unreadOf, sortMessagesBySeq } from '@/utils/chat'
import { fillSeqGap } from './fillSeqGap'
import type { LinkAckBody } from '@/entity'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 自己发出消息的 ACK（EventType.ACK，body 为 { id, chatId, seq }）处理器。
 *
 * 1) 回填该消息后端分配的 seq（保证刷新后排序正确）；
 * 2) seq 补洞：ACK 携带的 seq 与本地会话最新 seq 出现空洞时（自己发消息前漏收了他人消息），
 *    按区间补齐缺失的中间消息（发消息侧补洞）；
 * 3) 把会话的已读 seq、最新 seq 都推进到 ack.seq（自己发消息即已读到此处）；
 * 4) 用该消息内容刷新会话「最后一条消息」摘要与时间。
 *
 * 注意：与 ackResender 内部的 ACK 订阅（删除重发表记录）互不影响，各司其职。
 */
export class LinkAckEventHandler implements LinkEventHandler {
  readonly eventType = EventType.ACK

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    const ack = bodyToJson<LinkAckBody>(body)
    if (!ack?.id || !ack.chatId || typeof ack.seq !== 'number') return

    // 回填消息 seq（消息可能尚未入库则忽略）
    await patchMessage(ack.id, { seq: ack.seq })

    const conv = ctx.conversations.find((c) => c.chatId === ack.chatId)
    if (!conv) {
      // 会话不在内存中（可能还未加载），但 seq 已经更新到 IndexedDB，
      // 下次加载会话时会读取到正确的 seq，所以这里可以安全返回
      console.log(`[ACK] 收到 ${ack.id} 的 ACK，seq=${ack.seq}（会话未加载）`)
      return
    }

    // seq 补洞（发消息侧）：自己发消息得到的 seq 若跳过了本地最新 seq，
    // 说明发消息前漏收了他人消息，按 [本地最新 seq, ack.seq] 区间补齐中间消息。
    //
    // 机器人会话跳过：AI 消息走 BOT_MESSAGE 独立链路，不在 complete-message 的消息库里，
    // 补洞只会拿回空数组并白发一次请求；且一问一答本就不存在漏收他人消息的场景。
    const isBoot = conv.category === ChatSessionCategory.BOOT
    const sessionType = conv.isGroup ? 2 : 1
    const filled = isBoot ? false : await fillSeqGap(conv, ack.seq, sessionType, ctx, 'ACK')

    // 刷新后场景：消息可能在 IndexedDB 中但不在内存的 conv.messages 里。
    // 如果找不到对应的气泡，尝试从 IndexedDB 加载这条消息并插入到界面。
    let bubble = conv.messages.find((m) => m.backendId === ack.id)
    if (!bubble) {
      const stored = await getMessage(ack.id)
      if (stored && stored.fromMe) {
        // 从 IndexedDB 加载到的消息，转换成 UI 气泡并插入
        const nextId = conv.messages.length ? Math.max(...conv.messages.map((m) => m.id)) + 1 : 1
        bubble = {
          id: nextId,
          backendId: stored.id,
          seq: ack.seq,
          fromMe: true,
          sndId: stored.sndId,
          type: stored.type,
          text: stored.text,
          imageUrl: stored.imageUrl,
          imageUrls: stored.imageUrls,
          imageWidth: stored.imageWidth,
          imageHeight: stored.imageHeight,
          videoUrl: stored.videoUrl,
          fileUrl: stored.fileUrl,
          fileName: stored.fileName,
          fileSuffix: stored.fileSuffix,
          fileSize: stored.fileSize,
          mentions: stored.mentions,
          mentionAll: stored.mentionAll,
          quote: stored.quote,
          time: formatTime(stored.timestamp),
          kind: stored.kind,
          status: 'sent',
        }
        conv.messages.push(bubble)
        console.log(`[ACK] 从 IndexedDB 恢复消息 ${ack.id} 到界面`)
      }
    }

    // 把刚发出消息的气泡回填 seq；补洞插入的他人消息（seq 更小）追加在了它后面，
    // 按 seq 重排即可纠正顺序（补洞的中间消息排到这条之前）。
    if (bubble) bubble.seq = ack.seq
    if (filled) sortMessagesBySeq(conv)

    conv.lastMsgSeq = Math.max(Number.isFinite(conv.lastMsgSeq) ? conv.lastMsgSeq : 0, ack.seq)
    // lastReadSeq 取最大值保证单调递增：一次发多条（图片+文字）时多个 ACK 可能乱序到达，
    // 若直接赋值会被较小的 seq 回退，导致 lastMsgSeq > lastReadSeq 冒出「假未读」。
    // 自己发出的消息天然已读，位点只进不退。
    // 位点先按 0 兜底再取 max：位点为 undefined 时 Math.max(undefined, seq) 会算出 NaN，
    // 之后这个会话的未读数恒为 NaN，收到别人消息也不再冒红色角标。
    conv.lastReadSeq = Math.max(Number.isFinite(conv.lastReadSeq) ? conv.lastReadSeq : 0, ack.seq)
    conv.unread = unreadOf(conv.lastMsgSeq, conv.lastReadSeq)

    // 用刚发出的这条消息刷新会话最后一条摘要/时间
    const sent = await getMessage(ack.id)
    const patch: Partial<StoredSession> = {
      lastMsgSeq: conv.lastMsgSeq,
      lastReadSeq: conv.lastReadSeq,
      unreadCount: conv.unread,
    }
    if (sent) {
      // 文本消息把 {@uid}/{@all} 占位符还原成 @昵称（用发送时的 mentions 快照，无需群成员缓存）；
      // 其余类型走通用摘要。否则会话列表会短暂显示 {@uid} 原文，直到刷新才由后端摘要纠正。
      const summary =
        sent.kind === 'text' && sent.type === MessageType.TEXT_MESSAGE
          ? renderMentionText(sent.text, { snapshots: sent.mentions })
          : summaryOf(sent.kind, sent.text)
      conv.lastMsgSummary = summary
      conv.time = formatTime(sent.timestamp)
      conv.lastMsgTime = sent.timestamp
      // 自己发的消息：群摘要不加发送者前缀
      const hasMention = !!(sent.mentions?.length || sent.mentionAll)
      conv.lastMsgFromMe = true
      conv.lastMsgSndName = undefined
      conv.lastMsgHasMention = hasMention
      patch.lastMsgSummary = summary
      patch.lastMsgTime = sent.timestamp
      patch.lastMsgFromMe = true
      patch.lastMsgSndName = undefined
      patch.lastMsgHasMention = hasMention
    }
    void patchSession(conv.chatId, patch)

    // 自己发消息也刷新了最新时间，会话栏重新排序
    ctx.sortConversations()
  }
}
