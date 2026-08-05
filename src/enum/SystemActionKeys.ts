/**
 * 系统消息动作，对应后端 com.link.im.constant.SystemActionKeys。
 *
 * MessageType.SYSTEM_MESSAGE(1000) 只说明「这是一条系统消息」，具体是哪一种
 * 由 data 体（SystemData）里的 action 决定：后端一个 SystemData 派生出 N 个子类，
 * 每个子类在构造时把自己的 action 写死（如 SystemGrabRedPacketData → GRAB_RED_PACKET），
 * 前端据此分派到对应的渲染器（见 utils/chat/system.ts）。
 *
 * 数值与后端严格一致，不要随意改动。
 * 新增系统消息类型时：这里加一个 key，system.ts 里注册一个渲染器，别处不用动。
 */
export enum SystemActionKeys {
  /** 抢红包：某人领取了某人的红包（SystemGrabRedPacketData） */
  GRAB_RED_PACKET = 3,
}

/**
 * 把 data 体里的 action 字段规整成数值。
 * 后端是 int，但 JSON 反序列化后个别链路（如会话摘要里的 JSON 串）可能拿到字符串，
 * 统一在这里收口；非法值返回 NaN，交由调用方按「未支持的 action」处理。
 */
export function toActionCode(action: unknown): number {
  const n = typeof action === 'number' ? action : Number(action)
  return Number.isFinite(n) ? n : NaN
}
