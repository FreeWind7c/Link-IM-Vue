/**
 * 群通话（TRTC）与后端的同步模型。
 *
 * ── 与一对一通话的本质区别 ──
 * 一对一（{@link LinkRTCCall}）里，后端是**信令中枢**：CALL/ACCEPT/OFFER/ANSWER/CANDIDATE
 * 全部经由自建 WebSocket 转发，后端转发即代表事实发生。
 *
 * 群通话走 TRTC，呼叫/接听/拒接/挂断的信令跑在**腾讯云 IM 的长连接**上（TUICallKit.init()
 * 内部会创建并登录一个 chat 实例），后端完全看不见。因此这里的所有事件都是
 * **事后上报（sync）**：TRTC 侧已经发生了，前端把既成事实同步给后端记账。
 *
 * 由此带来两条后端必须注意的语义差异：
 *  1. 上报是「通知」不是「请求」——后端不该也无法否决它，只能落库；
 *  2. 上报可能重复、乱序、丢失（发送方掉线就发不出来），后端必须按
 *     (messageId + eventType + userId) 幂等处理，且不能假设一定收得齐。
 */

/**
 * 群通话同步事件类型。
 *
 * 与一对一的 RTCEventType 刻意**分开编号**：一对一那套是 WebRTC 协商信令
 * （含 OFFER/ANSWER/CANDIDATE），群通话这套纯粹是状态上报，两者语义不同，
 * 混用同一个枚举会让后端 handler 难以区分「该转发」还是「该记账」。
 *
 * 后端建议新增 EventType.RTC_GROUP_CALL（见下方 RTC_GROUP_CALL_ACTION）承载，
 * 与 RTC_CALL(1019) 分流到不同 handler。
 */
export enum GroupRtcEventType {
  /** 主叫发起群通话（本端调用 TRTC calls() 成功后上报，只有主叫会发） */
  CALL = 1,
  /** 被叫收到来电（TRTC 弹出接听界面时上报，用于统计「振铃」，后端可选择忽略） */
  RINGING = 2,
  /** 某人接听（本端点了接听后上报，每个接听者各报各的） */
  ACCEPT = 3,
  /** 某人拒接（本端点了拒绝后上报） */
  REJECT = 4,
  /** 某人进入房间（TRTC onUserJoin，通话中的每个人都会收到，需去重） */
  USER_ENTER = 5,
  /** 某人离开房间（TRTC onUserLeave） */
  USER_LEAVE = 6,
  /** 某人超时未接听（TRTC onUserNoResponse） */
  NO_RESPONSE = 7,
  /** 某人忙线（TRTC onUserLineBusy） */
  LINE_BUSY = 8,
  /** 本端通话结束（TRTC onCallEnd，接通后结束，带 duration） */
  HANG_UP = 9,
  /** 通话未接通即结束（TRTC onCallNotConnected：全员拒接/超时/主叫取消） */
  NOT_CONNECTED = 10,
  /** 通话中邀请了新成员（TRTC onUserInviting） */
  INVITE = 11,
}

/**
 * 群通话参与者状态，落库用。与 {@link GroupRtcEventType} 的映射关系：
 * ACCEPT/USER_ENTER → JOINED，REJECT → REJECTED，NO_RESPONSE → NO_RESPONSE，
 * USER_LEAVE/HANG_UP → LEFT。
 */
export enum GroupCallMemberStatus {
  /** 已邀请，尚未应答（振铃中） */
  INVITED = 0,
  /** 已接听并进入房间 */
  JOINED = 1,
  /** 已离开（正常挂断或中途退出） */
  LEFT = 2,
  /** 主动拒接 */
  REJECTED = 3,
  /** 超时未接听 */
  NO_RESPONSE = 4,
  /** 忙线（对方正在另一通话中） */
  LINE_BUSY = 5,
}

/**
 * 整通群通话的最终状态，落在通话记录消息的 data.status 上。
 * 复用一对一的 RtcCallStatus 语义，便于前端气泡渲染共用一套逻辑。
 */
export enum GroupCallStatus {
  /** 呼叫中，尚无人接听 */
  CALLING = 0,
  /** 通话中（已有人接听） */
  CONNECTED = 1,
  /** 已结束（有人接听过，带时长） */
  FINISHED = 2,
  /** 无人接听即结束（全员拒接 / 超时 / 主叫取消） */
  NOT_CONNECTED = 3,
}

/**
 * 群通话同步帧的 body，通过 PackData(action=RTC_GROUP_CALL) 发往后端。
 *
 * 后端对应的 Java 模型建议：com.link.common.core.model.call.LinkRtcGroupCall。
 * 注意所有字段都由**上报方**填写，后端应校验 sndId 与连接持有的登录用户一致，
 * 防止伪造他人状态（前端字段不可信）。
 */
export interface LinkRtcGroupCall {
  /** 上报方用户 ID（即当前登录用户，后端应以连接上的登录态为准做校验） */
  sndId: string

  /**
   * 事件所描述的目标用户 ID。
   * - 自身状态类事件（CALL/ACCEPT/REJECT/HANG_UP）：等于 sndId；
   * - 观察他人类事件（USER_ENTER/USER_LEAVE/NO_RESPONSE/LINE_BUSY/INVITE）：为被观察者的 ID。
   * 这类事件群内多人都会上报同一份，后端需按 (messageId,eventType,targetId) 幂等去重。
   */
  targetId: string

  /** 会话 ID（群会话的 chatId，与群消息同一个会话） */
  chatId: string

  /** 群 ID（群的实际 ID，与 chatId 不同） */
  groupId: string

  /**
   * 本次通话的消息 ID，**贯穿整通通话的唯一标识**。
   * 由主叫生成，经 TRTC 的 userData 字段透传给所有被叫（见 {@link GroupCallUserData}），
   * 使三端上报能落到同一条通话记录上。这是整个方案能对齐的关键。
   */
  messageId: string

  /** 群通话同步事件类型，见 {@link GroupRtcEventType} */
  eventType: number

  /** 媒体类型：0=语音 1=视频，见 RtcMediaType（与一对一保持一致） */
  mediaType: number

  /** TRTC 房间号（strRoomID），便于排查问题时与腾讯云控制台对账，业务上非必需 */
  roomId: string

  /** TRTC 侧的通话唯一 ID（callId），同上，用于对账排查 */
  callId: string

  /**
   * 本次通话的完整参与者名单（主叫 + 所有被邀请者，含主叫自己）。
   * 仅 CALL 事件必填，其余事件可为空数组——后端在建记录时用它初始化参与者列表。
   */
  userIds: string[]

  /**
   * 通话时长（秒）。仅 HANG_UP 事件有意义，取自 TRTC 上报的通话时长。
   * 后端可用它校准 endTime - startTime 的计算结果。
   */
  duration: number

  /** 事件发生的客户端时间戳（毫秒）。仅供参考，落库时间应以服务端为准（客户端时钟不可信） */
  timestamp: number
}

/**
 * 通过 TRTC `calls({ userData })` 透传的载荷（JSON 序列化后传输）。
 *
 * TRTC 会把 userData 原样带给被叫端的 onCallReceived 事件
 * （引擎内部字段白名单已确认包含 userData），被叫据此得知本次通话的
 * messageId / chatId，从而让自己的上报与主叫落到同一条通话记录。
 *
 * 不用房间号做关联键，是因为房间号由 TRTC 分配、与业务会话无关，
 * 且同一房间号可能被复用，无法稳定标识「一次通话」。
 */
export interface GroupCallUserData {
  /** 本次通话的消息 ID（主叫生成） */
  messageId: string
  /** 群会话 ID */
  chatId: string
  /** 群 ID */
  groupId: string
  /** 媒体类型：0=语音 1=视频 */
  mediaType: number
}

/** 群通话呼叫超时（秒），传给 TRTC 的 timeout：超时未接听触发 onUserNoResponse */
export const GROUP_CALL_TIMEOUT_SEC = 30
