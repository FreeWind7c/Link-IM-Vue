import { message as antMessage } from 'ant-design-vue'
import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { createChat } from '@/api/chat'
import type { LinkFriend } from '@/model/entity/LinkFriend'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 推送 body 实际可能比 LinkFriend 多带 friendId（被同意方/申请方的对端 id），
 * 用于建会话时定位对端。
 */
type ApproveFriendBody = LinkFriend & { friendId?: string }

/**
 * 收到好友申请被同意推送（EventType.APPROVE_FRIEND）处理器：
 * user 和 friend 两端都会收到。把对应 pending 请求标记为已同意，刷新好友列表，
 * 再创建会话并拉取会话列表（新好友需先建会话才会出现在会话栏）。
 */
export class LinkApproveFriendEventHandler implements LinkEventHandler {
  readonly eventType = EventType.APPROVE_FRIEND

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    let friend: ApproveFriendBody
    try {
      friend = bodyToJson<ApproveFriendBody>(body)
    } catch (err) {
      console.warn('[APPROVE_FRIEND] 解析失败：', err)
      return
    }
    if (!friend) return

    antMessage.success(`你和 ${friend.nickname || '对方'} 已成为好友`)
    // 把对应的待处理请求标记为已同意（如果存在）
    const req = ctx.friendRequests.find(
      (r) => r.userId === friend.userId && r.status === 'pending',
    )
    if (req) req.status = 'accepted'

    // 刷新好友列表（联系人）
    ctx.loadFriends()

    // 先创建会话，再拉取会话列表（新好友需要先建会话才会出现在会话栏）
    // const myId = ctx.getMyId()
    // if (myId && friend.userId) {
    //   try {
    //     await createChat({ userId: myId, targetId: friend.friendId ?? '' })
    //   } catch (err) {
    //     console.error('[创建会话] 失败：', err)
    //   }
    // }
    ctx.loadChats()
  }
}
