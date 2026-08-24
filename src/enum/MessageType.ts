/**
 * 消息类型，对应后端 com.link.im.model.message.MessageType。
 * 即消息体（AbstractMessage）中的 type 字段，标识 data 体的业务类型。
 *
 * 注意：与协议帧的 action（EventType）不是一回事——
 *  - EventType 是协议层 action（如单聊 1010、群聊 1011）；
 *  - MessageType 是业务层消息类型（文本 1001、图片 1002…），决定 data 体的具体结构。
 *
 * 保持数值与后端严格一致，不要随意改动。
 */
export enum MessageType {
  /** 系统消息 */
  SYSTEM_MESSAGE = 1000,
  /** 文本消息 */
  TEXT_MESSAGE = 1001,
  /** 图片消息 */
  IMAGE_MESSAGE = 1002,
  /** 视频消息 */
  VIDEO_MESSAGE = 1003,
  /** 语音消息 */
  VOICE_MESSAGE = 1004,
  /** 文件消息 */
  FILE_MESSAGE = 1005,
  /** 通知消息（入群、移除等） */
  NOTICE_MESSAGE = 1006,
  /** 红包消息 */
  RED_PACK_MESSAGE = 1007,
  /** RTC 通话消息 */
  RTC_CALL_MESSAGE = 1008,
}

/** type 值 → MessageType 的反查索引，对应后端的 TYPE_INDEX */
const TYPE_INDEX = new Map<number, MessageType>(
  (Object.values(MessageType).filter((v) => typeof v === 'number') as MessageType[]).map((v) => [
    v,
    v,
  ]),
)

/**
 * 根据消息体中的 type 字段反查消息类型，未知 type 返回 undefined。
 * 对应后端 MessageType.fromType(int)。
 */
export function fromType(type: number): MessageType | undefined {
  return TYPE_INDEX.get(type)
}
