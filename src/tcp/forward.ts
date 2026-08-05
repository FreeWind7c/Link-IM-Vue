/**
 * 单聊转发的「发送侧」：构建 LinkSingleForward + 本地校验 + 组帧发送。
 *
 * 上行 action = EventType.SINGLE_FORWARD，body 为一个 LinkSingleForward 对象。
 * 注意：转发请求走「即发即忘」，不接 ackResender——后端转发 handler 不回 ACK，
 * 若用可靠重发会因为永远等不到 ACK 而无限重发。
 */
import { EventType, encodePackJson } from '@/tcp/protocol'
import { tcpClient } from '@/tcp/client'
import { MessageType } from '@/enum/MessageType'
import type { Message } from '@/entity'

/** 单条被转发消息，对应后端 com.link.common.core.model.messge.ForwardMessage。 */
export interface ForwardMessage {
  /** 原消息 id */
  id: string
  /** 消息内容类型（MessageType，如文本 1001、图片 1002） */
  type: number
  /** 消息内容对象「序列化成的 JSON 字符串」，如 '{"content":"你好"}'（注意是字符串，不是对象） */
  data: string
}

/** 转发接收者，对应后端 RcvInfo。 */
export interface RcvInfo {
  /** 接收者用户 id */
  rcvId: string
  /** 接收者会话消息类型：单聊填 EventType.DEFAULT_MESSAGE(1010) */
  type: number
  /** 接收者会话 id */
  chatId: string
}

/** 转发请求体，对应后端 LinkSingleForward。 */
export interface LinkSingleForward {
  /** 发送者用户 id */
  sndId: string
  /** 当前会话 id */
  sessionId: string
  /** 接收者列表（字段名与后端一致，就叫 rcvId） */
  rcvId: RcvInfo[]
  /** 要转发的消息列表 */
  messages: ForwardMessage[]
}

/** 后端硬限制——必须与后端一致；超限后端「静默丢弃」不回任何错误，所以前端先拦。 */
export const MAX_FORWARD_MESSAGES = 100
export const MAX_FORWARD_RECEIVERS = 10
/** 单条内容最大字节数（UTF-8）。注意按字节，不是字符：中文 1 字 3 字节。 */
export const MAX_MESSAGE_BYTES = 16 * 1024

const encoder = new TextEncoder()

export type ForwardValidationReason =
  | 'empty' // 没有消息或没有接收者
  | 'too_many_messages' // 超过 100 条
  | 'too_many_receivers' // 超过 10 人
  | 'message_too_large' // 某条内容超过 16KB

export type SendForwardResult = { ok: true } | { ok: false; reason: ForwardValidationReason; index?: number }

/**
 * 校验并发送转发请求。
 * @returns 校验不过返回 { ok:false, reason }（并且不发送）；通过则组帧发送并返回 { ok:true }。
 *          message_too_large 时 index 指向越界的那条消息下标，便于 UI 提示。
 */
export function sendForward(forward: LinkSingleForward): SendForwardResult {
  if (!forward.messages?.length || !forward.rcvId?.length) return { ok: false, reason: 'empty' }
  if (forward.messages.length > MAX_FORWARD_MESSAGES) return { ok: false, reason: 'too_many_messages' }
  if (forward.rcvId.length > MAX_FORWARD_RECEIVERS) return { ok: false, reason: 'too_many_receivers' }
  for (let i = 0; i < forward.messages.length; i++) {
    const m = forward.messages[i]
    if (m && encoder.encode(m.data).length > MAX_MESSAGE_BYTES)
      return { ok: false, reason: 'message_too_large', index: i }
  }

  const frame = encodePackJson(EventType.SINGLE_FORWARD, forward)
  console.log('[转发] 发送数据包 action=SINGLE_FORWARD(1017)', {
    body: JSON.stringify(forward),
    frameBytes: frame.byteLength,
    connected: tcpClient.isConnected,
  })
  const sent = tcpClient.sendBinary(frame)
  console.log('[转发] sendBinary 已调用，立即发出=', sent, '(false 表示连接未就绪、已入队等待重连)')
  return { ok: true }
}

/**
 * 把聊天框里的一条 UI 消息还原成后端 ForwardMessage。
 * UI 层把内容拆成了 text/imageUrl/videoUrl 等字段，这里按 type 重建后端 data 结构并序列化成字符串。
 * 不可转发（无 backendId、或语音/红包等无法承载的类型）返回 null，由调用方过滤。
 */
export function buildForwardMessage(msg: Message): ForwardMessage | null {
  const id = msg.backendId
  const type = msg.type
  if (!id || typeof type !== 'number') return null

  let data: unknown
  switch (type) {
    case MessageType.TEXT_MESSAGE:
      data = { content: msg.text ?? '', mentions: msg.mentions ?? [], mentionAll: msg.mentionAll ?? false }
      break
    case MessageType.IMAGE_MESSAGE:
      data = { url: msg.imageUrl ?? '', width: msg.imageWidth ?? 0, height: msg.imageHeight ?? 0 }
      break
    case MessageType.VIDEO_MESSAGE:
      data = { url: msg.videoUrl ?? '' }
      break
    default:
      return null // 语音/红包/通知等暂不支持转发
  }
  return { id, type, data: JSON.stringify(data) }
}
