import { getMessage, patchMessage } from '@/tcp/messageStore'
import type { Conversation } from '@/entity'

/**
 * 把「某人领了某个红包」并入本地那条红包消息的 claimantIds。
 *
 * 后端每次抢红包都会做两件事：给红包消息 addToSet 一个 claimantId、再发一条抢红包系统消息
 * （SystemGrabRedPacketData，带 packetMessageId）。端上收到系统消息后调用本函数，
 * 把同一个人并进本地那条红包消息，红包气泡即刻从「领取红包」变成「已领取」——
 * 不用等下次拉历史，也不用点开才知道自己领过。
 *
 * 与 LinkUpdateRedPacketEventHandler 一样分两处落：
 *  1) 本地消息队列（IndexedDB）——保证刷新后不回退；
 *  2) 内存里的气泡——让当前正在看的这一屏立刻变。
 * 两处各自判空、互不阻塞：消息可能还没入库，或所在会话尚未 hydrate。
 *
 * 幂等：已经在列表里就不重复并入。所以「自己抢成功后本地先乐观更新」与
 * 「随后收到后端广播的系统消息」重复调用是安全的。
 *
 * @param packetMessageId 红包消息的后端 id（SystemGrabRedPacketData.packetMessageId），非红包 id
 * @param claimantId      领取者 id
 * @param conv            红包消息所在会话（用于刷内存气泡），拿不到时只落库
 */
export async function applyRedPacketGrab(
  packetMessageId: string,
  claimantId: string,
  conv?: Conversation,
): Promise<void> {
  if (!packetMessageId || !claimantId) return

  // 1) 落库。patchMessage 是浅合并，redPack 得先读出来再整体替换，
  //    否则会把 packetId / blessing 等同层字段一起冲掉。
  const stored = await getMessage(packetMessageId)
  if (stored?.redPack) {
    // 老记录没有 claimantIds 字段，按空数组起步
    const ids = stored.redPack.claimantIds ?? []
    if (!ids.includes(claimantId)) {
      await patchMessage(packetMessageId, {
        redPack: { ...stored.redPack, claimantIds: [...ids, claimantId] },
      })
    }
  }

  // 2) 刷内存气泡（会话未加载消息时找不到，跳过即可——下次 hydrate 会读到已落库的新值）
  const bubble = conv?.messages.find((m) => m.backendId === packetMessageId)
  if (bubble?.redPack) {
    const ids = bubble.redPack.claimantIds ?? []
    // 整体替换而非 push：确保依赖 claimantIds 的 computed 一定重算
    if (!ids.includes(claimantId)) bubble.redPack.claimantIds = [...ids, claimantId]
  }
}
