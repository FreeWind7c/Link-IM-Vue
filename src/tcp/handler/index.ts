import type { LinkEventHandler } from './LinkEventHandler'
import { LinkDefaultMessageEventHandler } from './LinkDefaultMessageEventHandler'
import { LinkGroupMessageEventHandler } from './LinkGroupMessageEventHandler'
import { LinkAckEventHandler } from './LinkAckEventHandler'
import { LinkAddFriendEventHandler } from './LinkAddFriendEventHandler'
import { LinkApproveFriendEventHandler } from './LinkApproveFriendEventHandler'
import { LinkRemoveGroupMemberEventHandler } from './LinkRemoveGroupMemberEventHandler'
import { LinkJoinGroupEventHandler } from './LinkJoinGroupEventHandler'
import { LinkSingleForwardEventHandler } from './LinkSingleForwardEventHandler'
import { LinkRtcCallEventHandler } from './LinkRtcCallEventHandler'
import { LinkUpdateMessageEventHandler } from './LinkUpdateMessageEventHandler'
import { LinkBotMessageEventHandler } from './LinkBotMessageEventHandler'

export type { LinkEventHandler } from './LinkEventHandler'
export type { ChatContext } from './ChatContext'
export { LinkDefaultMessageEventHandler } from './LinkDefaultMessageEventHandler'
export { LinkGroupMessageEventHandler } from './LinkGroupMessageEventHandler'
export { LinkAckEventHandler } from './LinkAckEventHandler'
export { LinkAddFriendEventHandler } from './LinkAddFriendEventHandler'
export { LinkApproveFriendEventHandler } from './LinkApproveFriendEventHandler'
export { LinkRemoveGroupMemberEventHandler } from './LinkRemoveGroupMemberEventHandler'
export { LinkJoinGroupEventHandler } from './LinkJoinGroupEventHandler'
export { LinkSingleForwardEventHandler } from './LinkSingleForwardEventHandler'
export { LinkRtcCallEventHandler } from './LinkRtcCallEventHandler'
export { LinkUpdateMessageEventHandler } from './LinkUpdateMessageEventHandler'
export { LinkBotMessageEventHandler } from './LinkBotMessageEventHandler'

/**
 * 全部事件处理器实例。useChatController 据此把每个处理器订阅到 tcpClient
 * 对应的 EventType 名称上（按需注册/注销）。
 */
export function createEventHandlers(): LinkEventHandler[] {
  return [
    new LinkDefaultMessageEventHandler(),
    new LinkGroupMessageEventHandler(),
    new LinkAckEventHandler(),
    new LinkAddFriendEventHandler(),
    new LinkApproveFriendEventHandler(),
    new LinkRemoveGroupMemberEventHandler(),
    new LinkJoinGroupEventHandler(),
    new LinkSingleForwardEventHandler(),
    new LinkRtcCallEventHandler(),
    new LinkUpdateMessageEventHandler(),
    new LinkBotMessageEventHandler(),
  ]
}
