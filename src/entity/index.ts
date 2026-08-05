/**
 * UI 层视图模型统一出口。
 * 这些类型只描述「聊天页怎么渲染/交互」，与 src/model/entity 下的后端对齐 VO 区分开。
 */
export type { MessageKind } from './MessageKind'
export type { Message, NoticeInfo, NoticeUser, SystemInfo, RtcCallInfo, RedPackInfo } from './Message'
export type { MessageQuote } from './Quote'
export type { LinkMention } from '@/model/data'
export type { Conversation } from './Conversation'
export type { PendingMedia, MediaPayload } from './PendingMedia'
export type { FriendRequest } from './FriendRequest'
export type { Notification } from './Notification'
export type { WalletRecord } from './WalletRecord'
export type { LinkAckBody } from './LinkAckBody'
