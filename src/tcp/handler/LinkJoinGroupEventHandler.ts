import { message as antMessage } from 'ant-design-vue'
import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import type { LinkJoinGroup } from '@/model/entity/LinkJoinGroup'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 被邀请进群推送（EventType.JOIN_GROUP）处理器：
 * 管理员把我邀请进群时，后端推送一条新会话（body.session，结构同 /chat/pull-chat 的 LinkChatInfoVO）。
 * 收到后把这条会话 upsert 进本地会话表并加入聊天栏、重新排序，无需重新拉取整个会话列表。
 */
export class LinkJoinGroupEventHandler implements LinkEventHandler {
  readonly eventType = EventType.JOIN_GROUP

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    let data: LinkJoinGroup
    try {
      data = bodyToJson<LinkJoinGroup>(body)
    } catch (err) {
      console.warn('[JOIN_GROUP] 解析失败：', err)
      return
    }
    const session = data?.session
    if (!session || !session.chatId) {
      console.warn('[JOIN_GROUP] 缺少会话数据，忽略：', data)
      return
    }

    // 落本地会话表 + 加入会话列表 + 重排序（合并位点，刷新后不丢）
    await ctx.upsertConversation(session)
    antMessage.info(`你已加入群聊「${session.title || '新群聊'}」`)
  }
}
