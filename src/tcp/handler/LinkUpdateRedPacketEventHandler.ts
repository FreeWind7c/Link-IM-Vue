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
 * 按 messageId 定位到那条红包消息，把封面状态刷成最新值：
 *  1) 本地消息队列（IndexedDB）里的快照——保证刷新后不回退到「进行中」；
 *  2) 内存里的气泡——让当前正在看的这一屏立刻变成「已领完 / 已过期」。
 *
 * 消息可能还没入库或所在会话尚未 hydrate，两处各自判空、互不阻塞。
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
    if (!update?.messageId || typeof update.status !== 'number') return
    console.log('update_red_packet:', update)

    // 1) 落库。patchMessage 是浅合并，redPack 得先读出来再整体替换，
    //    否则会把 packetId / blessing 等同层字段一起冲掉。
    const stored = await getMessage(update.messageId)
    if (stored?.redPack) {
      await patchMessage(update.messageId, {
        redPack: { ...stored.redPack, status: update.status },
      })
    }

    // 2) 刷内存气泡（会话未加载消息时找不到，跳过即可——下次 hydrate 会读到已落库的新状态）
    const conv = ctx.conversations.find((c) => c.chatId === update.chatId)
    const bubble = conv?.messages.find((m) => m.backendId === update.messageId)
    if (bubble?.redPack) bubble.redPack.status = update.status
  }
}
