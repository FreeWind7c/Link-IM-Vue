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

  /**
   * 单聊转发。
   *  - 上行(客户端→服务器)：body 为单个 LinkSingleForward（含 rcvId 列表 + messages 列表）；
   *  - 下行(服务器→客户端)：body 为「一个 AbstractMessage 数组」（一个接收者的整批转发消息，
   *    同一会话、按 seq 升序、一帧到齐、不分块）。
   * 同一 action 上下行结构不同，注意区分。
   */
  SINGLE_FORWARD = 1017,

  /** 发起 RTC 通话（语音/视频）：body 为 LinkRTCCall */
  RTC_CALL = 1019,

  /**
   * 群通话（TRTC）状态同步：body 为 LinkRtcGroupCall。
   *
   * 与 RTC_CALL(1019) 的区别：1019 是自建 WebRTC 的**信令转发**（后端是中枢，
   * 收到即转发给对端）；本 action 是 TRTC 群通话的**事后状态上报**——呼叫信令
   * 已在腾讯云 IM 通道上完成，后端只负责落库记账，不需要也无法转发给参与者
   * （参与者的通话界面由 TRTC 自己驱动）。
   *
   * 后端可选择在收到后向群内其他成员推送「通话中」状态用于 UI 提示，
   * 但那属于业务增强，与通话本身的连通性无关。
   */
  RTC_GROUP_CALL = 1020,

  /**
   * 顶号下线（被动）：后端 LinkLoginAuthEventHandler 检测到同一 userId+platform
   * 重复登录时，先给**旧连接**推这一帧、随后关闭旧连接。body 为空（0 字节），
   * 不需要解析。
   *
   * 收到即表示「自己已被别处登录顶掉」，前端须断开长连接（且不自动重连）、
   * 清空本地全部登录态与缓存、回到登录页。处理逻辑见 tcp/forceOffline.ts。
   */
  USER_EXIT = 1021,

  /**
   * 红包状态变更：后端在红包被抢完 / 过期退款时向会话内成员推送，
   * body 为 LinkRedPacketUpdate（chatId + messageId + packetId + status）。
   *
   * 收到后据此把本地那条红包消息的封面状态刷新掉，
   * 免得用户点开一个已经抢完的红包再被后端驳回。
   */
  UPDATE_RED_PACKET = 1022,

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
