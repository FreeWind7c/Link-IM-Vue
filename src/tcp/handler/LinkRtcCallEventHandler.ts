import { EventType } from '@/enum/EventType'
import { bodyToJson } from '@/tcp/protocol'
import { RTCEventType, type LinkRTCCall } from '@/model/entity/LinkRTCCall'
import { onAccepted } from './LinkRtcEventHandler'
import { rtcSession } from '@/tcp/rtc/rtcSession'
import type { LinkEventHandler } from './LinkEventHandler'
import type { ChatContext } from './ChatContext'

/**
 * 收到 RTC 事件（EventType.RTC_CALL）处理器。
 * body 为后端转发的 LinkRTCCall；按其内层 eventType（RTCEventType）分派：
 *  - CALL：对端来电 → 交给 ctx.onIncomingCall 弹出「接受/拒绝」框；
 *  - ACCEPT：对端已接受 → 主叫侧发 OFFER 开始协商；
 *  - OFFER/ANSWER/CANDIDATE：交给 rtcSession 完成 WebRTC 协商；
 *  - CANCEL/HANG_UP/UNANSWERED：通话结束（拒绝 / 挂断 / 主叫超时自动取消）→
 *    关闭 rtc 会话与通话/来电弹窗。
 */
export class LinkRtcCallEventHandler implements LinkEventHandler {
  readonly eventType = EventType.RTC_CALL

  handle(body: Uint8Array, ctx: ChatContext): void {
    let call: LinkRTCCall
    try {
      call = bodyToJson<LinkRTCCall>(body)
    } catch (err) {
      console.warn('[RTC_CALL] 解析失败：', err)
      return
    }
    if (!call || !call.sndId) return
    console.log('rtc_call:', call)

    switch (call.eventType) {
      case RTCEventType.CALL:
        // 对端来电：弹出接受/拒绝框
        ctx.onIncomingCall(call)
        break
      case RTCEventType.ACCEPT:
        // A 收到 B 的接受：被动接受处理（createOffer → 发 OFFER）
        void onAccepted(call)
        break
      case RTCEventType.OFFER:
        // B 收到 A 的 offer：存 remote → createAnswer → 发 ANSWER
        void rtcSession.handleOffer(call)
        break
      case RTCEventType.ANSWER:
        // A 收到 B 的 answer：存 remote，协商完成
        void rtcSession.handleAnswer(call)
        break
      case RTCEventType.CANDIDATE:
        // 双方：收到对端 ICE candidate → addIceCandidate
        void rtcSession.handleCandidate(call)
        break
      case RTCEventType.CANCEL:
      case RTCEventType.UNANSWERED:
      case RTCEventType.HANG_UP:
        // 对端取消/拒绝/呼叫超时未接听/挂断：关闭 rtc 会话 + 关闭通话/来电弹窗。
        // UNANSWERED 与 CANCEL 在前端处理上一致（都是接通前结束），
        // 区别只在后端落库的通话记录状态（未接听 / 已取消）。
        console.log('rtc_end:', call)
        rtcSession.close()
        ctx.onCallEnded()
        break
      default:
        break
    }
  }
}
