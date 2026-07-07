/**
 * 二进制协议编解码，对应后端 com.link.core.model.data.PackData：
 *
 *   magic  : short (2 字节)  —— 协议魔数，与后端约定的固定常量
 *   action : short (2 字节)  —— 动作类型，对应后端 EventType
 *   length : int   (4 字节)  —— body 的字节长度
 *   body   : byte[] (length 字节) —— 业务数据
 *
 * 字节序：大端（网络字节序），与 Java ByteBuffer / Netty ByteBuf / DataOutputStream 默认一致。
 */

import { EventType } from '@/enum/EventType'

// 动作类型直接复用后端枚举 EventType
export { EventType }

/** 协议魔数 —— TODO: 替换为后端约定的真实值 */
export const MAGIC = 0x59C3

/** 头部固定字节数：magic(2) + action(2) + length(4) */
export const HEADER_SIZE = 8

export interface PackData {
  magic: number
  action: number
  body: Uint8Array
}

const textEncoder = new TextEncoder()
const textDecoder = new TextDecoder()

/**
 * 将 action + body 编码为 PackData 二进制帧。
 * @param action 动作类型
 * @param body   业务数据，字符串会按 UTF-8 编码
 * @param magic  魔数，默认使用 MAGIC
 */
export function encodePack(
  action: number,
  body: Uint8Array | string,
  magic = MAGIC,
): ArrayBuffer {
  const bodyBytes = typeof body === 'string' ? textEncoder.encode(body) : body
  const buffer = new ArrayBuffer(HEADER_SIZE + bodyBytes.length)
  const view = new DataView(buffer)
  view.setUint16(0, magic, false) // magic，大端
  view.setUint16(2, action, false) // action，大端
  view.setUint32(4, bodyBytes.length, false) // length，大端
  new Uint8Array(buffer, HEADER_SIZE).set(bodyBytes) // body

  return buffer
}

/** 便捷方法：body 为 JSON 对象，自动序列化后编码 */
export function encodePackJson(action: number, payload: unknown, magic = MAGIC): ArrayBuffer {
  return encodePack(action, JSON.stringify(payload), magic)
}

/** 构建心跳帧：action=HEARTBEAT，空 body（length=0） */
export function encodeHeartbeat(magic = MAGIC): ArrayBuffer {
  return encodePack(EventType.HEARTBEAT, new Uint8Array(0), magic)
}

/** 解析收到的二进制帧为 PackData */
export function decodePack(buffer: ArrayBuffer): PackData {
  const view = new DataView(buffer)
  const magic = view.getUint16(0, false)
  const action = view.getUint16(2, false)
  const length = view.getUint32(4, false)
  const body = new Uint8Array(buffer, HEADER_SIZE, length)
  return { magic, action, body }
}

/** 把 body 字节转为字符串（UTF-8） */
export function bodyToString(body: Uint8Array): string {
  return textDecoder.decode(body)
}

/** 把 body 字节按 JSON 解析 */
export function bodyToJson<T = unknown>(body: Uint8Array): T {
  return JSON.parse(bodyToString(body)) as T
}
