import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { getMessage, patchMessage } from '@/tcp/messageStore'
import type { LinkRedPacketUpdate } from '@/model/entity/LinkRedPacketUpdate'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 红包状态变更（EventType.UPDATE_RED_PACKET）处理器。
 * body 为 LinkRedPacketUpdate：红包被抢完 / 过期退款时后端推给会话内成员。
 *
 * 更新消息中的红包数据（message.redPack），UI 会通过重新加载消息触发更新。
 */
export class LinkUpdateRedPacketEventHandler implements LinkEventHandler {
  readonly eventType = EventType.UPDATE_RED_PACKET

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    let update: LinkRedPacketUpdate
    try {
      update = bodyToJson<LinkRedPacketUpdate>(body)
    } catch (err) {
      console.warn('[UPDATE_RED_PACKET] 解析失败：', err)
      return
    }
    if (!update?.packetId || typeof update.status !== 'number') return
    console.log('[UPDATE_RED_PACKET] 收到红包更新：', update)

    // 通过 messageId 直接查找消息
    if (!update.messageId) {
      console.warn('[UPDATE_RED_PACKET] 缺少 messageId，无法更新消息')
      return
    }

    const message = await getMessage(update.messageId)
    if (!message) {
      console.warn(`[UPDATE_RED_PACKET] 消息不存在: ${update.messageId}`)
      return
    }

    if (!message.redPack) {
      console.warn(`[UPDATE_RED_PACKET] 消息 ${update.messageId} 不是红包消息`)
      return
    }

    // 更新红包数据
    const updatedRedPack = {
      ...message.redPack,
      status: update.status,
      remainCount: update.remainCount,
      remainAmount:
        typeof update.remainAmount === 'string'
          ? parseFloat(update.remainAmount) || 0
          : update.remainAmount,
      claimantIds: update.claimantId
        ? [...new Set([...(message.redPack.claimantIds || []), update.claimantId])]
        : message.redPack.claimantIds || [],
    }

    await patchMessage(update.messageId, { redPack: updatedRedPack })
    console.log(`[UPDATE_RED_PACKET] 已更新消息 ${update.messageId} 的红包数据`, updatedRedPack)

    // 如果是当前活跃会话，找到对应的会话并更新其消息列表中的红包数据
    const conv = ctx.conversations.find((c) => c.chatId === update.chatId)
    if (conv) {
      const msg = conv.messages.find((m) => m.backendId === update.messageId)
      if (msg && msg.redPack) {
        msg.redPack = updatedRedPack
        console.log(`[UPDATE_RED_PACKET] 已更新会话内存中的消息红包数据`)
      }
    }
  }
}
