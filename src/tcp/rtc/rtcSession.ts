import { getAuthCredentials } from '@/tcp/auth'
import { tcpClient } from '@/tcp/client'
import { EventType, encodePackJson } from '@/tcp/protocol'
import { RTCEventType, type LinkRTCCall } from '@/model/entity/LinkRTCCall'

/**
 * 一次通话的 WebRTC 会话（单例）。贯穿整个通话持有唯一的 RTCPeerConnection，
 * 是 offer/answer/candidate 信令与本地/远端媒体的中枢。
 *
 * 协商流程（A 主叫 / B 被叫，CALL、ACCEPT 已在信令层完成）：
 *   A 收到 ACCEPT → handleAccepted：createOffer → setLocalDescription → 发 OFFER
 *   B 收到 OFFER  → handleOffer：   setRemoteDescription → createAnswer → setLocalDescription → 发 ANSWER
 *   A 收到 ANSWER → handleAnswer：  setRemoteDescription
 *   双方 onicecandidate → 发 CANDIDATE；对端 handleCandidate → addIceCandidate
 *
 * 关键健壮性：
 *  - OFFER 可能早于本端 start()（B 采集媒体还没好）→ 暂存 pendingOffer，start 后重放。
 *  - CANDIDATE 可能早于 setRemoteDescription → 暂存 pendingCandidates，设完远端再灌入。
 */

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
}

type RemoteStreamHandler = (stream: MediaStream) => void
type AcceptedHandler = () => void

class RtcSession {
  private pc: RTCPeerConnection | null = null
  /** 对端用户 id：A 为被叫、B 为主叫 */
  private peerId = ''
  /** 媒体类型（0 语音 / 1 视频），沿用整通电话 */
  private mediaType = 0
  /** 会话 id（整通电话一致） */
  private chatId = ''
  /** 通话消息 id（主叫生成，被叫回显，整通电话一致） */
  private messageId = ''
  private localStream: MediaStream | null = null
  private remoteStream: MediaStream | null = null
  private onRemoteStream: RemoteStreamHandler | null = null
  /** 对端接受通话（收到 ACCEPT）回调：主叫据此取消呼叫超时定时器 */
  private onAccepted: AcceptedHandler | null = null
  /** 远端描述设置前，暂存早到的 ICE candidate */
  private pendingCandidates: RTCIceCandidateInit[] = []
  /** 本端 start() 前，暂存早到的 OFFER（B 侧） */
  private pendingOffer: RTCSessionDescriptionInit | null = null

  /** 注册远端流回调（CallModal 用它渲染对端画面/声音） */
  setRemoteStreamHandler(cb: RemoteStreamHandler | null): void {
    this.onRemoteStream = cb
  }

  /**
   * 注册「对端已接受」回调（CallModal 用它清掉呼叫超时定时器）。
   * ACCEPT 早于媒体真正流通，所以用它而非远端流回调来判定「已接通」，
   * 避免 ICE 协商稍慢就误判成未接听。
   */
  setAcceptedHandler(cb: AcceptedHandler | null): void {
    this.onAccepted = cb
  }

  /**
   * 登记本次通话的 chatId/messageId：
   *  - 主叫（call）时生成新的 messageId 并传入；
   *  - 被叫（accept/reject）时回显来电携带的值。
   * 之后本端所有信令都带上它们。
   */
  setCallMeta(chatId: string, messageId: string): void {
    this.chatId = chatId
    this.messageId = messageId
  }

  /** 取当前通话的 chatId/messageId（供信令发送带上） */
  getCallMeta(): { chatId: string; messageId: string } {
    return { chatId: this.chatId, messageId: this.messageId }
  }

  /** 是否已有活跃会话 */
  get active(): boolean {
    return this.pc !== null
  }

  /**
   * 建立 pc 并绑定本地流。主叫 / 被叫在各自本地媒体采集成功后调用。
   * @param peerId      对端用户 id
   * @param mediaType   媒体类型（0 语音 / 1 视频）
   * @param localStream 本端已采集的媒体流
   */
  start(peerId: string, mediaType: number, localStream: MediaStream): void {
    // 先保存早到的 OFFER：close() 会清空 pendingOffer，必须在其之前取出
    const earlyOffer = this.pendingOffer
    this.close()
    this.peerId = peerId
    this.mediaType = mediaType
    this.localStream = localStream
    this.remoteStream = new MediaStream()

    const pc = new RTCPeerConnection(RTC_CONFIG)
    this.pc = pc

    // 本地轨道加入 pc
    localStream.getTracks().forEach((t) => pc.addTrack(t, localStream))

    // 本端 ICE candidate → 发给对端
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        this.send(RTCEventType.CANDIDATE, JSON.stringify(e.candidate.toJSON()))
      }
    }

    // 收到对端轨道 → 汇入远端流并回调渲染
    pc.ontrack = (e) => {
      const remote = this.remoteStream!
      if (e.streams[0]) {
        e.streams[0].getTracks().forEach((t) => remote.addTrack(t))
      } else {
        remote.addTrack(e.track)
      }
      this.onRemoteStream?.(remote)
    }

    pc.onconnectionstatechange = () => {
      console.log('[RTC] connectionState:', pc.connectionState)
    }

    // B 侧：OFFER 早于 start 到达（close() 前已保存），现在补处理
    if (earlyOffer) {
      void this.applyOffer(earlyOffer)
    }
  }

  /** A 侧：收到 B 的 ACCEPT → 生成 offer 存 local → 发 OFFER 给 B */
  async handleAccepted(_call: LinkRTCCall): Promise<void> {
    // 先通知上层「对端已接受」（清掉呼叫超时定时器），再走协商；
    // 即使下面 pc 未就绪提前返回，也不该再判定成未接听。
    this.onAccepted?.()
    const pc = this.pc
    if (!pc) {
      console.warn('[RTC] 收到 ACCEPT 但本地会话未就绪')
      return
    }
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    this.send(RTCEventType.OFFER, JSON.stringify(offer))
  }

  /** B 侧：收到 A 的 OFFER → 存 remote → 生成 answer 存 local → 发 ANSWER 给 A */
  async handleOffer(callData: LinkRTCCall): Promise<void> {
    const offer = this.parse<RTCSessionDescriptionInit>(callData.data)
    if (!offer) return
    if (!this.pc) {
      // 本端还没 start（采集未完成）：暂存，start() 后重放
      this.pendingOffer = offer
      return
    }
    await this.applyOffer(offer)
  }

  /** A 侧：收到 B 的 ANSWER → 存 remote，完成协商 */
  async handleAnswer(callData: LinkRTCCall): Promise<void> {
    const answer = this.parse<RTCSessionDescriptionInit>(callData.data)
    if (!answer || !this.pc) return
    await this.pc.setRemoteDescription(answer)
    await this.drainCandidates()
  }

  /** 双方：收到对端 CANDIDATE → addIceCandidate（远端未就绪则暂存） */
  async handleCandidate(callData: LinkRTCCall): Promise<void> {
    const cand = this.parse<RTCIceCandidateInit>(callData.data)
    if (!cand) return
    if (!this.pc || !this.pc.remoteDescription) {
      this.pendingCandidates.push(cand)
      return
    }
    try {
      await this.pc.addIceCandidate(cand)
    } catch (err) {
      console.warn('[RTC] addIceCandidate 失败：', err)
    }
  }

  /** 关闭会话：停止 pc、清空暂存与流引用（本地流的轨道由采集方 stop） */
  close(): void {
    if (this.pc) {
      this.pc.onicecandidate = null
      this.pc.ontrack = null
      this.pc.onconnectionstatechange = null
      this.pc.close()
      this.pc = null
    }
    this.remoteStream = null
    this.localStream = null
    this.pendingCandidates = []
    this.pendingOffer = null
  }

  // ---------- 内部 ----------

  /** 设置远端 offer → 灌入暂存 candidate → 生成并发送 answer */
  private async applyOffer(offer: RTCSessionDescriptionInit): Promise<void> {
    const pc = this.pc!
    await pc.setRemoteDescription(offer)
    await this.drainCandidates()
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    this.send(RTCEventType.ANSWER, JSON.stringify(answer))
  }

  /** 灌入设置远端描述前暂存的 candidate */
  private async drainCandidates(): Promise<void> {
    if (!this.pc) return
    const list = this.pendingCandidates
    this.pendingCandidates = []
    for (const c of list) {
      try {
        await this.pc.addIceCandidate(c)
      } catch (err) {
        console.warn('[RTC] 重放 candidate 失败：', err)
      }
    }
  }

  /** 发送一条 RTC 信令帧（body 为 LinkRTCCall），带上整通电话一致的 chatId/messageId */
  private send(eventType: number, data = ''): void {
    const sndId = getAuthCredentials()?.userId ?? ''
    const payload: LinkRTCCall = {
      sndId,
      rcvId: this.peerId,
      chatId: this.chatId,
      messageId: this.messageId,
      eventType,
      mediaType: this.mediaType,
      data,
    }
    tcpClient.sendBinary(encodePackJson(EventType.RTC_CALL, payload))
  }

  private parse<T>(data: string): T | null {
    if (!data) return null
    try {
      return JSON.parse(data) as T
    } catch (err) {
      console.warn('[RTC] 信令 data 解析失败：', err)
      return null
    }
  }
}

/** 全局唯一通话会话 */
export const rtcSession = new RtcSession()
