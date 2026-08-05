import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { AbstractMessage } from '@/model/message'
import { LinkDefaultMessageEventHandler } from './LinkDefaultMessageEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 单聊转发（EventType.SINGLE_FORWARD）下行处理器。
 *
 * 与单聊/群聊的唯一区别：后端把「一个接收者的多条转发消息」打包成 **一个 AbstractMessage 数组**
 * 放在一帧里下发（不分块；整批同一 chatId、按 seq 升序）。这里解析出数组后，对每条复用父类的
 * handleOne，从而完全复用补洞/幂等入库/位点/未读/摘要/排序等逻辑——无需重复实现。
 *
 * 说明：
 *  - replyAck=false：后端转发不做超时重发，接收方无需回 ACK（与群聊一致）。
 *  - sessionType=1：单聊（补洞请求用）。
 *  - 每条消息自带 id/seq/chatId，独立幂等入库；收到 1 帧还是多帧、重复到达都不影响，无需跨帧重组。
 */
export class LinkSingleForwardEventHandler extends LinkDefaultMessageEventHandler {
  readonly eventType = EventType.SINGLE_FORWARD
  protected readonly logTag = 'SINGLE_FORWARD'
  protected readonly replyAck = false
  protected readonly sessionType = 1

  async handle(body: Uint8Array, ctx: ChatContext): Promise<void> {
    const list = bodyToJson<AbstractMessage[]>(body)
    if (!Array.isArray(list) || list.length === 0) return
    console.log(`[${this.logTag}] 收到转发批次：${list.length} 条`)

    // 整批已按 seq 升序（后端保证），顺序逐条处理；await 串行以保证补洞/入库顺序与展示顺序一致。
    for (const msg of list) {
      await this.handleOne(msg, ctx)
    }
  }
}
