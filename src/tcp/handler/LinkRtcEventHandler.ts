import { EventType, encodePackJson } from '@/tcp/protocol'
import { getAuthCredentials } from '@/tcp/auth'
import { tcpClient } from '@/tcp/client'
import { RtcMediaType, RTCEventType, type LinkRTCCall } from '@/model/entity/LinkRTCCall'
import { rtcSession } from '@/tcp/rtc/rtcSession'
import { genMessageId } from '@/utils/chat'

/**
 * 采集本地媒体。
 * @param mode voice：只采音频；video：音视频都采集
 * @returns 本地 MediaStream，交给通话弹窗渲染 / 后续 WebRTC 使用
 */
export const collectMedia = async (mode: 'voice' | 'video' = 'video'): Promise<MediaStream> => {
    const constraints: MediaStreamConstraints =
        mode === 'video' ? { video: true, audio: true } : { video: false, audio: true }
    const localStream = await navigator.mediaDevices.getUserMedia(constraints)
    return localStream
}

/**
 * 发起通话请求：向对端发送 RTC_CALL 帧（body 为 LinkRTCCall）。
 * 采集本地媒体成功后调用。此处生成本次通话的 messageId 并连同 chatId
 * 一起登记到 rtcSession（贯穿整通电话，后续所有信令都带上）。
 * @param rcvId  接收方用户 ID
 * @param mode   voice=语音 / video=视频
 * @param chatId 会话记录 id（Conversation.chatId）
 * @returns 是否已发出（连接未就绪时进入发送队列，仍返回 true）
 */
export const call = (rcvId: string, mode: 'voice' | 'video', chatId: string): boolean => {
    const messageId = genMessageId()
    rtcSession.setCallMeta(chatId, messageId)
    return sendSignal(
        rcvId,
        // 点击拨号即 RTC 信令 CALL；外层 PackData 的 action 才是 RTC_CALL(1019)
        RTCEventType.CALL,
        mode === 'video' ? RtcMediaType.VIDEO : RtcMediaType.VOICE,
    )
}

/**
 * 通用信令发送：把一条 LinkRTCCall 打包成 RTC_CALL 帧发出。
 * OFFER/ANSWER/CANDIDATE 用 data 携带序列化后的 SDP / candidate。
 * chatId/messageId 取自 rtcSession（整通电话一致）。
 * @param rcvId     接收方用户 ID
 * @param eventType RTC 信令子类型（RTCEventType）
 * @param mediaType 媒体类型（0 语音 / 1 视频）
 * @param data      信令负载（JSON 字符串），CALL/ACCEPT/CANCEL 可空
 * @returns 是否已发出（连接未就绪时进入发送队列，仍返回 true）
 */
export const sendSignal = (
    rcvId: string,
    eventType: number,
    mediaType: number,
    data = '',
): boolean => {
    const sndId = getAuthCredentials()?.userId ?? ''
    const { chatId, messageId } = rtcSession.getCallMeta()
    const payload: LinkRTCCall = { sndId, rcvId, chatId, messageId, eventType, mediaType, data }
    const frame = encodePackJson(EventType.RTC_CALL, payload)
    return tcpClient.sendBinary(frame)
}

/**
 * 应答来电：向主叫方回 ACCEPT / CANCEL（body 仍为 LinkRTCCall）。
 * 由被叫（B）调用：sndId=B（本端），rcvId=A（主叫），后端据此转发给 A。
 * @param rcvId     主叫方用户 ID（来电的 sndId）
 * @param accepted  true=接受(ACCEPT) / false=拒绝(CANCEL)
 * @param mediaType 沿用来电的媒体类型（0 语音 / 1 视频）
 * @returns 是否已发出（连接未就绪时进入发送队列，仍返回 true）
 */
export const respond = (rcvId: string, accepted: boolean, mediaType: number): boolean => {
    return sendSignal(
        rcvId,
        accepted ? RTCEventType.ACCEPT : RTCEventType.CANCEL,
        mediaType,
    )
}

/**
 * 主动接受（B 点击「接受」时调用）：向主叫 A 回 ACCEPT。
 * 登记来电携带的 chatId/messageId，使本端后续所有信令沿用同一标识。
 * @param rcvId     主叫方用户 ID（来电的 sndId）
 * @param mediaType 沿用来电的媒体类型（0 语音 / 1 视频）
 * @param chatId    来电携带的会话 id
 * @param messageId 来电携带的通话消息 id（主叫生成）
 * @returns 是否已发出
 */
export const accept = (
    rcvId: string,
    mediaType: number,
    chatId: string,
    messageId: string,
): boolean => {
    // 仅发 ACCEPT；WebRTC 会话（pc/offer/answer）由 rtcSession 在本地媒体采集成功后建立。
    rtcSession.setCallMeta(chatId, messageId)
    return respond(rcvId, true, mediaType)
}

/**
 * 主动拒绝（B 点击「拒绝」时调用）：向主叫 A 回 CANCEL。
 * @param rcvId     主叫方用户 ID（来电的 sndId）
 * @param mediaType 沿用来电的媒体类型（0 语音 / 1 视频）
 * @param chatId    来电携带的会话 id
 * @param messageId 来电携带的通话消息 id（主叫生成）
 * @returns 是否已发出
 */
export const reject = (
    rcvId: string,
    mediaType: number,
    chatId: string,
    messageId: string,
): boolean => {
    rtcSession.setCallMeta(chatId, messageId)
    return respond(rcvId, false, mediaType)
}

/**
 * 主动挂断（接通后本端点「挂断」时调用）：向对端发 HANG_UP。
 * 无论主叫被叫，任一方挂断都发此信令；对端收到后关闭流与弹窗。
 * 注意：接通前主叫点挂断属于「取消」，应走 {@link cancel} 而非本函数。
 * @param rcvId     对端用户 ID
 * @param mediaType 沿用本通电话的媒体类型（0 语音 / 1 视频）
 * @returns 是否已发出
 */
export const hangUp = (rcvId: string, mediaType: number): boolean => {
    return sendSignal(rcvId, RTCEventType.HANG_UP, mediaType)
}

/**
 * 主叫接通前主动取消（对方还没接就挂掉）：向被叫发 CANCEL。
 * 与被叫拒接（{@link reject}）发的是同一个信令，靠 sndId 是主叫还是被叫区分，
 * 后端据此把通话记录落成「已取消」（{@link RtcCallStatus.CANCELED}）
 * 或「已拒绝」（{@link RtcCallStatus.REJECTED}）。
 * @param rcvId     被叫用户 ID
 * @param mediaType 沿用本通电话的媒体类型（0 语音 / 1 视频）
 * @returns 是否已发出
 */
export const cancel = (rcvId: string, mediaType: number): boolean => {
    return sendSignal(rcvId, RTCEventType.CANCEL, mediaType)
}

/**
 * 呼叫超时自动取消（主叫拨号后 RTC_CALL_TIMEOUT_MS 内对方仍未接听时调用）：
 * 向被叫发 UNANSWERED。数据格式与 CANCEL 完全一致（同一个 LinkRTCCall 结构、
 * 同样带本通电话的 chatId/messageId），仅 eventType 不同，
 * 便于后端把通话记录落成「未接听」而非「已拒绝」。
 * @param rcvId     被叫用户 ID
 * @param mediaType 沿用本通电话的媒体类型（0 语音 / 1 视频）
 * @returns 是否已发出（连接未就绪时进入发送队列，仍返回 true）
 */
export const unanswered = (rcvId: string, mediaType: number): boolean => {
    return sendSignal(rcvId, RTCEventType.UNANSWERED, mediaType)
}

/**
 * 被动接受（A 收到 B 的 ACCEPT 事件时调用）：对端已接通。
 * 交给 rtcSession：createOffer → setLocalDescription → 发 OFFER 给 B。
 * 前提：A 主叫时本地媒体采集成功后已调用 rtcSession.start()。
 * @param call 后端转发来的 LinkRTCCall（sndId=B 被叫，rcvId=A 本端）
 */
export const onAccepted = (call: LinkRTCCall): Promise<void> => {
    console.log('[RTC] 对端已接受通话：', call)
    return rtcSession.handleAccepted(call)
}
