import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { patchMessage } from '@/tcp/messageStore'
import { voToStored } from '@/utils/chat/mapper'
import type { LinkDefaultMessageVO } from '@/model/entity/LinkDefaultMessageVO'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 消息更新（EventType.UPDATE_MESSAGE）处理器。
 * body 为完整的 AbstractMessage：后端在消息内容需要更新时推送。
 *
 * 根据 messageId 替换本地对应的消息，实现消息的实时更新。
 * 常见场景：红包状态变更、消息撤回、消息编辑等。
 */
export class LinkUpdateMessageEventHandler implements LinkEventHandler {
  readonly eventType = EventType.UPDATE_MESSAGE

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {

    let messageVO: LinkDefaultMessageVO
    try {
      messageVO = bodyToJson<LinkDefaultMessageVO>(body)
    } catch (err) {
      console.warn('[UPDATE_MESSAGE] 解析失败：', err)
      return
    }

    if (!messageVO?.id) {
      console.warn('[UPDATE_MESSAGE] 消息缺少 id')
      return
    }

    console.log('[UPDATE_MESSAGE] 收到消息更新：', messageVO)

    const myId = ctx.getMyId()
    // 将 VO 转换为存储格式
    const storedMessage = voToStored(messageVO, myId)

    // 更新 IndexedDB 中的消息（整条替换）
    await patchMessage(messageVO.id, storedMessage)
    console.log(`[UPDATE_MESSAGE] 已更新消息 ${messageVO.id} 到 IndexedDB`)

    // 更新内存中会话的消息列表（触发 Vue 响应式更新）
    const conv = ctx.conversations.find((c) => c.chatId === messageVO.chatId)
    if (conv) {
      const msgIndex = conv.messages.findIndex((m) => m.backendId === messageVO.id)
      if (msgIndex !== -1) {
        // 保留原消息的 UI 状态（id、status 等），更新数据字段
        const originalMsg = conv.messages[msgIndex]
        const { toUiMessage } = await import('@/utils/chat/mapper')
        const updatedMsg = toUiMessage(storedMessage, originalMsg.id)

        // 保留原消息的发送状态（如果是自己发的）
        if (originalMsg.fromMe && originalMsg.status) {
          updatedMsg.status = originalMsg.status
        }

        conv.messages[msgIndex] = updatedMsg
        console.log(`[UPDATE_MESSAGE] 已更新会话内存中的消息`)
      }
    }
  }
}
