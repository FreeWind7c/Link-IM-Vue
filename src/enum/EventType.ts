/**
 * 事件类型，对应后端 com.link.core.event.EventType。
 * 每个枚举值即协议帧中的 action 字段（short，2 字节）。
 *
 * 注意：保持数值与后端严格一致，不要随意改动。
 */
export enum EventType {
  /** 心跳 */
  HEARTBEAT = 1,
  /** 确认应答 */
  ACK = 2,
  /** 登录 */
  LOGIN = 1001,
  /** 登出 */
  LOGOUT = 1002,
  /** 单聊（默认消息） */
  DEFAULT_MESSAGE = 1010,
  /** 群聊消息 */
  GROUP_MESSAGE = 1011,
  ADD_FRIEND=  1012,
  APPROVE_FRIEND = 1013,
  REMOVE_GROUP_MEMBER = 1014,
  /** 被邀请进群：后端给被邀请人推送，body 为 LinkJoinGroup（内含一条新会话） */
  JOIN_GROUP = 1015,

}

/** action 值 → EventType 的反查索引，对应后端的 ACTION_INDEX */
const ACTION_INDEX = new Map<number, EventType>(
  (Object.values(EventType).filter((v) => typeof v === 'number') as EventType[]).map((v) => [v, v]),
)

/**
 * 根据协议中的 action 字段反查事件类型，未知 action 返回 undefined。
 * 对应后端 EventType.fromAction(short)。
 */
export function fromAction(action: number): EventType | undefined {
  return ACTION_INDEX.get(action)
}

/** 取枚举对应的 action 数值（语义对齐后端的 getAction()，TS 中枚举值本身即 action） */
export function getAction(type: EventType): number {
  return type
}
