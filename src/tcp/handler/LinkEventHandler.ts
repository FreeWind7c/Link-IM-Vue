import type { EventType } from '@/enum/EventType'
import type { ChatContext } from './ChatContext'

/**
 * WebSocket 事件处理器接口，对应后端 com.link.core.event.EventHandler 的命名约定。
 * 每个处理器只负责一种 EventType 的业务：解析 body → 操作聊天页状态（经 ChatContext）。
 *
 * 实现类命名为 LinkXxxEventHandler（如 LinkDefaultMessageEventHandler）。
 */
export interface LinkEventHandler {
  /** 该处理器负责的事件类型 */
  readonly eventType: EventType

  /**
   * 处理一帧消息。
   * @param body WebSocket 收到的二进制 body（Uint8Array），由处理器自行按需解析
   * @param ctx  聊天页共享上下文
   */
  handle(body: Uint8Array, ctx: ChatContext): void | Promise<void>
}
