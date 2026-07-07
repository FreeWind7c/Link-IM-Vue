import { message as antMessage } from 'ant-design-vue'
import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { nowTime } from '@/utils/chat'
import type { LinkFriend } from '@/model/entity/LinkFriend'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 收到好友添加推送（EventType.ADD_FRIEND）处理器：对方添加了我。
 * 在新朋友列表插入一条 pending 请求（去重），并弹提示。
 */
export class LinkAddFriendEventHandler implements LinkEventHandler {
  readonly eventType = EventType.ADD_FRIEND

  handle(body: Uint8Array, ctx: ChatContext): void {
    let friend: LinkFriend
    try {
      friend = bodyToJson<LinkFriend>(body)
    } catch (err) {
      console.warn('[ADD_FRIEND] 解析失败：', err)
      return
    }
    console.log('add_friend:', friend)
    if (!friend || !friend.userId) return

    // 去重：同一个人重复推送只保留一条 pending
    const exist = ctx.friendRequests.find(
      (r) => r.userId === friend.userId && r.status === 'pending',
    )
    if (exist) return

    ctx.friendRequests.unshift({
      userId: friend.userId,
      nickname: friend.nickname,
      avatar: friend.avatar,
      status: 'pending',
      time: nowTime(),
    })
    antMessage.info(`${friend.nickname || '有人'} 请求添加你为好友`)
  }
}
