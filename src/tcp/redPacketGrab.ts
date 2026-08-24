import { getMessage } from '@/tcp/messageStore'
import { getRedPacket, updateRedPacket } from '@/tcp/redPacketDB'
import type { Conversation } from '@/entity'

/**
 * 把「某人领了某个红包」并入红包表的 claimantIds。
 *
 * 后端每次抢红包都会做两件事：给红包消息 addToSet 一个 claimantId、再发一条抢红包系统消息
 * （SystemGrabRedPacketData，带 packetMessageId）。端上收到系统消息后调用本函数，
 * 把同一个人并进红包表，红包气泡即刻从「领取红包」变成「已领取」——
 * 不用等下次拉历史，也不用点开才知道自己领过。
 *
 * 更新红包表（IndexedDB），UI 通过 useRedPacket 自动响应式刷新。
 *
 * 幂等：已经在列表里就不重复并入。所以「自己抢成功后本地先乐观更新」与
 * 「随后收到后端广播的系统消息」重复调用是安全的。
 *
 * @param packetMessageId 红包消息的后端 id（SystemGrabRedPacketData.packetMessageId），非红包 id
 * @param claimantId      领取者 id
 * @param conv            红包消息所在会话（用于查找 packetId），拿不到时通过消息表查找
 */
export async function applyRedPacketGrab(
  packetMessageId: string,
  claimantId: string,
  conv?: Conversation,
): Promise<void> {
  if (!packetMessageId || !claimantId) return

  // 1) 找到红包 ID（从消息中获取 packetId）
  let packetId: string | undefined

  // 先从会话内存中查找（快速）
  if (conv) {
    const bubble = conv.messages.find((m) => m.backendId === packetMessageId)
    packetId = bubble?.redPack?.packetId
  }

  // 如果内存中找不到，从消息表中查找
  if (!packetId) {
    const stored = await getMessage(packetMessageId)
    packetId = stored?.redPack?.packetId
  }

  if (!packetId) {
    console.warn('[applyRedPacketGrab] 红包消息不存在或非红包类型：', packetMessageId)
    return
  }

  // 2) 更新红包表的 claimantIds
  const redPackRecord = await getRedPacket(packetId)
  if (!redPackRecord) {
    console.warn('[applyRedPacketGrab] 红包表中找不到记录：', packetId)
    return
  }

  const ids = redPackRecord.claimantIds ?? []
  if (!ids.includes(claimantId)) {
    await updateRedPacket(packetId, {
      claimantIds: [...ids, claimantId],
    })
    console.log(`[applyRedPacketGrab] 更新红包领取人: ${packetId}, 新增: ${claimantId}`)
  }
}
