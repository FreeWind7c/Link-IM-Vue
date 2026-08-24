import { tcpClient } from '@/tcp/client'
import { EventType } from '@/enum/EventType'
import { createEventHandlers, type ChatContext } from '@/tcp/handler'
import { bodyToJson } from '@/tcp/protocol'

/**
 * 全局消息处理器，在应用启动时注册，不随页面切换而解绑。
 *
 * 解决的问题：
 * - 用户在群通话页面时，聊天页面被卸载，消息处理器被解绑
 * - 此时后端发送的通知消息（如"结束群通话"）无法被接收和处理
 * - 返回聊天页时需要刷新才能看到这些消息
 *
 * 通过将消息处理器提升到全局，确保无论在哪个页面都能接收和处理消息。
 */
class GlobalMessageHandler {
  private handlers = createEventHandlers()
  private offHandlers: Array<() => void> = []
  private registered = false

  /**
   * 注册全局消息处理器
   * @param ctx 聊天上下文，包含会话列表、用户ID等
   */
  register(ctx: ChatContext): void {
    if (this.registered) {
      console.log('[全局消息处理器] 已注册，跳过重复注册')
      return
    }

    console.log('[全局消息处理器] 注册消息处理器', ctx)

    for (const h of this.handlers) {
      const name = EventType[h.eventType]
      const off = tcpClient.on(name, (body) => {
        // 将 body 转换为 JSON 格式以便查看
        try {
          const bodyJson = bodyToJson(body as Uint8Array)
          console.log(`[全局消息处理器] 收到消息事件: ${name}`, `消息内容:`, bodyJson)
        } catch (err) {
          console.log(`[全局消息处理器] 收到消息事件: ${name}`, `消息内容(原始):`, body)
        }

        try {
          void h.handle(body as Uint8Array, ctx)
        } catch (err) {
          console.warn(`[${name}] 全局处理失败：`, err)
        }
      })
      this.offHandlers.push(off)
    }

    this.registered = true
    console.log('[全局消息处理器] 注册完成')
  }

  /**
   * 注销全局消息处理器（通常在应用退出/登出时调用）
   */
  unregister(): void {
    if (!this.registered) return

    console.log('[全局消息处理器] 注销消息处理器')

    this.offHandlers.forEach((off) => off())
    this.offHandlers.length = 0
    this.registered = false
  }

  isRegistered(): boolean {
    return this.registered
  }
}

export const globalMessageHandler = new GlobalMessageHandler()
