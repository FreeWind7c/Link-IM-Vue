/** 通话媒体类型：0=语音通话 1=视频通话 */
export enum RtcMediaType {
  VOICE = 0,
  VIDEO = 1,
}

/**
 * 通话记录状态，对应 RTC_CALL_MESSAGE（1007）消息 data 里的 status 字段。
 * 通话结束后后端落一条通话记录消息，前端按此状态渲染气泡文案。
 */
export enum RtcCallStatus {
  /** 未接通（拨过去没人接 / 主叫接通前取消） */
  UNCONNECTED = 0,
  /** 已接通（通话进行中） */
  CONNECTED = 1,
  /** 挂断（接通后结束，此时用 endTime - startTime 得到通话时长） */
  HANG_UP = 2,
  /** 被拒绝（接通前对方拒接） */
  REJECTED = 3,
  /** 已取消（主叫在对方接听前主动取消） */
  CANCELED = 4,
  /** 未接听（主叫呼叫超时自动取消，对应 RTCEventType.UNANSWERED） */
  UNANSWERED = 5,
}

/**
 * RTC 信令子类型，对应后端 com.link.core.enums.RTCEventType（short）。
 * 作为 LinkRTCCall.eventType 的取值，区分整套通话流程中的各个信令。
 * 注意：与外层 PackData 的 action（EventType.RTC_CALL=1019）不是一回事。
 */
export enum RTCEventType {
  /** 发起通话 */
  CALL = 1,
  /** 接受通话 */
  ACCEPT = 2,
  /** 取消 / 拒绝（接通前） */
  CANCEL = 3,
  /** WebRTC offer */
  OFFER = 4,
  /** WebRTC answer */
  ANSWER = 5,
  /** ICE candidate */
  CANDIDATE = 6,
  /** 挂断（接通后，任一方主动挂断） */
  HANG_UP = 7,
  /**
   * 未接通自动取消：主叫拨号后超过 {@link RTC_CALL_TIMEOUT_MS} 对方仍未接听，
   * 主叫端自动取消本次通话并发此信令。数据格式与 CANCEL 完全一致，仅事件类型不同，
   * 便于后端把通话记录落成「未接听」（{@link RtcCallStatus.UNANSWERED}）而非「已拒绝」。
   */
  UNANSWERED = 8,
}

/** 主叫呼叫超时时长（毫秒）：超过仍未接通则自动取消并发 UNANSWERED */
export const RTC_CALL_TIMEOUT_MS = 40_000

/**
 * 发起 RTC 通话的请求体，对应后端 com.link.core.model.data.LinkRTCCall。
 * 通过 PackData（action=RTC_CALL）发往后端，再转推给对端。
 */
export interface LinkRTCCall {
  /** 发起方用户 ID */
  sndId: string
  /** 接收方用户 ID */
  rcvId: string
  /** 会话记录 id（对应 Conversation.chatId / LinkChatInfoVO.chatId） */
  chatId: string
  /** 本次通话的消息 id（发起时前端生成，贯穿整通电话） */
  messageId: string
  /** RTC 信令子类型：见 {@link RTCEventType}，拨号为 CALL(1) */
  eventType: number
  /** 媒体类型：见 {@link RtcMediaType}，0=语音 1=视频 */
  mediaType: number
  /** 数据:携带的数据，通常为offer、answer、cadidate*/
  data:string
}
