import { message as antMessage } from 'ant-design-vue'
import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { patchSession } from '@/tcp/sessionStore'
import type { LinkRemoveGroup } from '@/model/entity/LinkRemoveGroup'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 收到「被移出群成员」推送（EventType.REMOVE_GROUP_MEMBER）处理器：
 * body 仅含 chatId。把对应会话置为不可聊天（active=false），并落本地会话表，
 * 使输入区/发送/上传被禁用；刷新后仍保持不可聊天。
 */
export class LinkRemoveGroupMemberEventHandler implements LinkEventHandler {
  readonly eventType = EventType.REMOVE_GROUP_MEMBER

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    let data: LinkRemoveGroup
    try {
      data = bodyToJson<LinkRemoveGroup>(body)
    } catch (err) {
      console.warn('[REMOVE_GROUP_MEMBER] 解析失败：', err)
      return
    }
    const chatId = data?.chatId
    if (!chatId) return

    // 更新内存中的会话（按 chatId 定位）
    const conv = ctx.conversations.find((c) => c.chatId === chatId)
    if (conv) {
      conv.active = false
      if (ctx.activeId === conv.id) {
        antMessage.warning('你已被移出该群，无法继续聊天')
      }
    }

    // 落本地会话表，刷新后仍保持不可聊天
    await patchSession(chatId, { active: false })
  }
}
