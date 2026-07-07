import type { LinkChatInfoVO } from './LinkChatInfoVO'

/**
 * 被邀请进群推送（EventType.JOIN_GROUP）的 body，对应后端 LinkJoinGroup。
 * 管理员邀请人进群时，后端给被邀请人推送此事件，携带一条新会话。
 *
 * session 即 /chat/pull-chat 返回的会话视图（LinkChatInfoVO），收到后直接 upsert 进
 * 本地会话表并加入聊天栏、重新排序，无需再次拉取会话列表。
 */
export interface LinkJoinGroup {
  /** 新加入群的会话（结构同 /chat/pull-chat 的 LinkChatInfoVO） */
  session: LinkChatInfoVO
}
