import { EventType } from '@/enum/EventType'
import { LinkDefaultMessageEventHandler } from './LinkDefaultMessageEventHandler'

/**
 * 群聊消息（EventType.GROUP_MESSAGE）处理器。
 *
 * 收到后端转发的群聊消息后的处理流程与单聊完全一致：回 ACK → 按 chatId 归属会话 →
 * 写本地消息队列 → 已 hydrate 的会话插入气泡 → 更新位点/未读/摘要并落库 → 会话栏重排。
 * 群聊与单聊都通过 chatId 归属到会话，AbstractMessage 字段一致，故直接复用单聊处理逻辑，
 * 仅事件类型与日志前缀不同。
 */
export class LinkGroupMessageEventHandler extends LinkDefaultMessageEventHandler {
  readonly eventType = EventType.GROUP_MESSAGE
  protected readonly logTag = 'GROUP_MESSAGE'
  // 群聊消息由后端扇出，前端不回 ACK
  protected readonly replyAck = false
  // 补洞请求的会话类型：群聊=2
  protected readonly sessionType = 2
}
