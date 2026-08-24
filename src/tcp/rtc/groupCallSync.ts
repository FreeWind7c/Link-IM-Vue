import { EventType, encodePackJson } from '@/tcp/protocol'
import { getAuthCredentials } from '@/tcp/auth'
import { tcpClient } from '@/tcp/client'
import { RtcMediaType } from '@/model/entity/LinkRTCCall'
import {
  GroupRtcEventType,
  type GroupCallUserData,
  type LinkRtcGroupCall,
} from '@/model/entity/LinkRtcGroupCall'
import { acceptCall, hangupCall, TrtcCallStatusCode } from '@/api/rtc'

/**
 * 群通话（TRTC）→ 自建后端 的状态同步层。
 *
 * ── 它解决的问题 ──
 * TRTC 的呼叫信令跑在腾讯云 IM 的长连接上，我们的后端完全感知不到通话的发生。
 * 本模块监听 TRTC 底层引擎（TUICallEngine）的事件，把「谁在什么时候做了什么」
 * 转成 RTC_GROUP_CALL 帧发给后端，让后端能落通话记录、更新会话摘要。
 *
 * ── 为什么监听 engine 而不是 TUIStore ──
 * TUICallKit 对外暴露的 TUIStore 是**状态快照**（callStatus/remoteUserInfoList…），
 * 只能看到「现在是什么样」，看不到「刚刚发生了什么」：
 *  - 无法区分某人是「拒接」还是「超时未接」——两者都只是从列表里消失；
 *  - 状态合并后可能丢失中间态（快速拒接可能来不及体现在快照上）。
 * 底层 engine 的事件是**离散事实**，语义精确且与上报模型一一对应，
 * 因此这里用 getTUICallEngineInstance() 拿到引擎实例直接监听。
 *
 * ── 上报的可靠性边界（后端必须知道）──
 * 这些上报是尽力而为的，以下情况会丢事件，后端不能假设收得齐：
 *  - 上报方浏览器崩溃 / 直接关标签页；
 *  - 上报瞬间 WebSocket 断线（tcpClient 有发送队列，但页面关闭就没了）；
 *  - 用户网络差导致 TRTC 事件本身就没到。
 * 同时因为 USER_ENTER/USER_LEAVE 这类事件**群内每个人都会收到并上报**，
 * 后端会收到同一事实的多份副本，必须按 (messageId, eventType, targetId) 幂等去重。
 * 兜底建议：后端对长时间无 HANG_UP 的通话记录做超时补偿，避免永久停在「通话中」。
 */

/** 与 TRTC 引擎约定的事件名（对应 TUICallEvent 枚举值，写死避免额外引入引擎包的类型依赖） */
const ENGINE_EVENT = {
  /** 收到来电（仅被叫）：event 含 callerId/calleeIdList/userData/roomID/callId */
  ON_CALL_RECEIVED: 'onCallReceived',
  /** 有人接听（主叫收到） */
  USER_ACCEPT: 'onUserAccept',
  /** 有人进房 */
  USER_ENTER: 'onUserJoin',
  /** 有人离开 */
  USER_LEAVE: 'onUserLeave',
  /** 有人拒接 */
  REJECT: 'onUserReject',
  /** 有人超时未接听 */
  NO_RESP: 'onUserNoResponse',
  /** 有人忙线 */
  LINE_BUSY: 'onUserLineBusy',
  /** 通话结束（接通后） */
  CALL_END: 'onCallEnd',
  /** 通话未接通即结束（全员拒接/超时/主叫取消） */
  NOT_CONNECTED: 'onCallNotConnected',
  /** 通话中邀请了新成员 */
  USER_INVITING: 'onUserInviting',
} as const

/**
 * 当前通话的上下文。TRTC 的事件回调里**不带** messageId/chatId
 * （它只认自己的 callId/roomId），所以必须由本模块在通话开始时记住，
 * 供后续每次上报带上，让所有事件归到同一条通话记录。
 */
interface CallContext {
  messageId: string
  chatId: string
  groupId: string
  mediaType: number
  roomId: string
  callId: string
  /** 完整参与者名单（含主叫），仅主叫端有完整值 */
  userIds: string[]
  /** 通话类型：1=单聊 2=群聊 */
  type: number
}

/** 来电信息：转交给 UI 层用于跳转通话页 */
export interface IncomingCallInfo {
  /** 主叫用户 ID */
  callerId: string
  /** 通话所属的群会话 ID（主叫未透传 userData 时为空串） */
  chatId: string
  /** 群 ID */
  groupId: string
  /** 0=语音 1=视频（RtcMediaType） */
  mediaType: number
}

class GroupCallSync {
  /** 已绑定的引擎实例，用于解绑时比对（引擎重建后旧实例上的监听无意义） */
  private engine: unknown = null
  private bound = false

  /** 当前通话上下文；无通话时为 null */
  private ctx: CallContext | null = null

  /**
   * 已上报过的事件指纹，用于本端幂等。
   * TRTC 某些事件可能重复触发（如网络抖动导致的重连），
   * 本端先去一次重，减少后端压力；后端仍需自己去重（多端上报本端无从知晓）。
   */
  private reported = new Set<string>()

  /** 绑定的监听器，解绑时需要传入同一个引用 */
  private listeners: Array<{ event: string; fn: (e: unknown) => void }> = []

  /**
   * 来电回调：被叫收到来电时触发一次，供 UI 层跳转到通话页。
   *
   * 为什么由本模块转发而不是让 UI 自己再监听一次 onCallReceived：
   * 事件名是与引擎约定的内部常量（见 ENGINE_EVENT），只在这里出现一次；
   * 而且本模块已经把 userData 解析成了 chatId/mediaType，UI 直接拿来用即可。
   */
  private incomingHandler: ((info: IncomingCallInfo) => void) | null = null

  /** 注册来电回调（传 null 取消）。同一时刻只有一个，后注册的覆盖先注册的 */
  onIncoming(fn: ((info: IncomingCallInfo) => void) | null): void {
    this.incomingHandler = fn
  }

  // ---------- 生命周期 ----------

  /**
   * 绑定 TRTC 引擎事件监听。在 TRTC init() 成功后调用一次即可。
   * 重复调用安全（已绑定则跳过）。
   * @param engine getTUICallEngineInstance() 返回的引擎实例
   */
  bind(engine: unknown): void {
    if (!engine) {
      console.warn('[GroupSync] 引擎实例为空，跳过绑定')
      return
    }
    if (this.bound && this.engine === engine) return
    // 引擎被重建（如重新登录）：先解绑旧的
    if (this.bound) this.unbind()

    this.engine = engine
    const on = (engine as { on?: (ev: string, fn: (e: unknown) => void) => void }).on
    if (typeof on !== 'function') {
      console.warn('[GroupSync] 引擎不支持 on()，无法监听事件')
      return
    }

    const reg = (event: string, fn: (e: unknown) => void) => {
      this.listeners.push({ event, fn })
      on.call(engine, event, fn)
    }

    reg(ENGINE_EVENT.ON_CALL_RECEIVED, (e) => this.onCallReceived(e))
    reg(ENGINE_EVENT.USER_ACCEPT, (e) => this.onUserAccept(e))
    reg(ENGINE_EVENT.USER_ENTER, (e) => this.onUserEnter(e))
    reg(ENGINE_EVENT.USER_LEAVE, (e) => this.onUserLeave(e))
    reg(ENGINE_EVENT.REJECT, (e) => this.onUserReject(e))
    reg(ENGINE_EVENT.NO_RESP, (e) => this.onNoResponse(e))
    reg(ENGINE_EVENT.LINE_BUSY, (e) => this.onLineBusy(e))
    reg(ENGINE_EVENT.CALL_END, (e) => this.onCallEnd(e))
    reg(ENGINE_EVENT.NOT_CONNECTED, (e) => this.onNotConnected(e))
    reg(ENGINE_EVENT.USER_INVITING, (e) => this.onUserInviting(e))

    this.bound = true
    console.log('[GroupSync] 已绑定 TRTC 引擎事件')
  }

  /** 解绑监听（登出 / 引擎销毁时调用） */
  unbind(): void {
    const engine = this.engine as { off?: (ev: string, fn: (e: unknown) => void) => void } | null
    if (engine && typeof engine.off === 'function') {
      for (const { event, fn } of this.listeners) {
        try {
          engine.off(event, fn)
        } catch (err) {
          console.warn('[GroupSync] 解绑失败：', event, err)
        }
      }
    }
    this.listeners = []
    this.engine = null
    this.bound = false
    this.ctx = null
    this.reported.clear()
  }

  // ---------- 主叫侧：发起通话 ----------

  /**
   * 主叫发起群通话时调用：登记上下文并上报 CALL 事件。
   * 必须在调用 TRTC calls() **之前**执行，这样即使 calls() 失败，
   * 后端也已有一条记录（后续的 NOT_CONNECTED 会把它更新为未接通）。
   *
   * @param messageId 本次通话的消息 ID（调用方用 genMessageId() 生成）
   * @param chatId    群会话 ID
   * @param groupId   群 ID
   * @param mediaType 0=语音 1=视频
   * @param userIds   被邀请者 ID 列表（不含自己）
   * @param roomId    房间号（从 /start-call 获取）
   * @returns 供 TRTC calls() 透传的 userData 字符串
   */
  startAsCaller(
    messageId: string,
    chatId: string,
    groupId: string,
    mediaType: number,
    userIds: string[],
    roomId: string,
    type: number,
  ): string {
    const myId = this.myId()
    this.ctx = {
      messageId,
      chatId,
      groupId,
      mediaType,
      roomId,
      callId: '',
      // 名单含主叫自己，后端据此初始化完整参与者列表
      userIds: [myId, ...userIds.filter((id) => id !== myId)],
      type,
    }
    this.reported.clear()
    this.report(GroupRtcEventType.CALL, myId, { userIds: this.ctx.userIds })
    const userData: GroupCallUserData = { messageId, chatId, groupId, mediaType }
    return JSON.stringify(userData)
  }

  /** 当前是否有活跃的通话上下文 */
  get active(): boolean {
    return this.ctx !== null
  }

  /** 取当前通话的 messageId（无通话返回空串），供 UI 展示或调试 */
  getMessageId(): string {
    return this.ctx?.messageId ?? ''
  }

  /** 取当前通话的 roomId（无通话返回空串） */
  getRoomId(): string {
    return this.ctx?.roomId ?? ''
  }

  /** 取当前通话的 chatId（无通话返回空串） */
  getChatId(): string {
    return this.ctx?.chatId ?? ''
  }

  /** 取当前通话的 type（无通话返回 0）：1=单聊 2=群聊 */
  getType(): number {
    return this.ctx?.type ?? 0
  }

  // ---------- 被叫侧 / 通话中：引擎事件 ----------

  /**
   * 被叫收到来电：从 userData 还原主叫带来的 messageId/chatId，建立本端上下文。
   * 这是被叫端所有后续上报能与主叫对齐的**唯一入口**——拿不到 userData
   * 就只能靠 callId 兜底（后端需自行关联，见下方降级处理）。
   */
  private onCallReceived(event: unknown): void {
    const e = this.asRecord(event)
    const userData = this.parseUserData(e.userData)
    const callId = this.str(e.callId)
    const roomId = this.str(e.strRoomID) || this.str(e.roomID)
    const callerId = this.str(e.callerId)
    const calleeIdList = Array.isArray(e.calleeIdList) ? e.calleeIdList.map(String) : []

    if (userData) {
      this.ctx = {
        messageId: userData.messageId,
        chatId: userData.chatId,
        groupId: userData.groupId,
        mediaType: userData.mediaType,
        roomId,
        callId,
        userIds: [callerId, ...calleeIdList].filter(Boolean),
        type: userData.groupId ? 2 : 1, // 有 groupId 为群聊，否则为单聊
      }
    } else {
      // 降级：主叫端版本较老或未透传 userData。此时本端无法得知 messageId，
      // 只能用 callId 作为关联键上报，由后端按 callId 归并到主叫建的那条记录。
      console.warn('[GroupSync] 来电未携带 userData，降级用 callId 关联')
      this.ctx = {
        messageId: '',
        chatId: '',
        groupId: '',
        mediaType: this.mediaTypeOf(e.callMediaType),
        roomId,
        callId,
        userIds: [callerId, ...calleeIdList].filter(Boolean),
        type: 1, // 降级时默认为单聊
      }
    }
    this.reported.clear()

    this.report(GroupRtcEventType.RINGING, this.myId())

    // 通知 UI 层跳转到通话页。放在上报之后：即使 UI 层回调抛错，记账也已经完成。
    // 回调本身出错不该影响通话——TUICallKit 的接听界面与这次跳转是两回事。
    try {
      this.incomingHandler?.({
        callerId,
        chatId: this.ctx.chatId,
        groupId: this.ctx.groupId,
        mediaType: this.ctx.mediaType,
      })
    } catch (err) {
      console.error('[GroupSync] 来电回调执行失败：', err)
    }
  }

  /**
   * 有人接听。主叫会收到每个被叫的接听事件；
   * 被叫自己接听时本端不触发此事件，靠 USER_ENTER 覆盖（见下）。
   */
  private onUserAccept(event: unknown): void {
    const userId = this.userIdOf(event)
    if (!userId) return
    this.report(GroupRtcEventType.ACCEPT, userId)
  }

  /**
   * 有人进房。这是「真正加入通话」的可靠信号：
   * ACCEPT 只表示点了接听，进房才代表媒体通道建立。
   * 后端建议以本事件（而非 ACCEPT）作为参与者状态转 JOINED 的依据。
   */
  private onUserEnter(event: unknown): void {
    const userId = this.userIdOf(event)
    if (!userId) return
    const roomId = this.ctx?.roomId || ''
    console.log('通话已接通', userId, 'roomId:', roomId)
    this.report(GroupRtcEventType.USER_ENTER, userId)

    // 上报接通事件给后端
    if (this.ctx?.chatId && roomId) {
      acceptCall({ chatId: this.ctx.chatId, roomId }).catch((err) => {
        console.warn('[GroupSync] 上报接通事件失败：', err)
      })
    }
  }

  /** 有人离开房间（正常挂断或中途退出） */
  private onUserLeave(event: unknown): void {
    const userId = this.userIdOf(event)
    if (!userId) return
    this.report(GroupRtcEventType.USER_LEAVE, userId)
  }

  /** 有人拒接。群通话中所有被邀请者都会收到此事件，故多端会上报同一事实 */
  private onUserReject(event: unknown): void {
    const userId = this.userIdOf(event)
    if (!userId) return
    const roomId = this.ctx?.roomId || ''
    console.log('对方拒绝', userId, 'roomId:', roomId)
    this.report(GroupRtcEventType.REJECT, userId)

    // 上报拒绝事件给后端（被动拒绝），仅单聊时调用
    if (this.ctx?.chatId && roomId && this.ctx?.type === 1) {
      hangupCall({
        chatId: this.ctx.chatId,
        roomId,
        eventType: TrtcCallStatusCode.REJECT
      }).catch((err) => {
        console.warn('[GroupSync] 上报拒绝事件失败：', err)
      })
    }
  }

  /**
   * 有人超时未接听。注意此事件的 payload 是 **userIDList（复数）**，
   * 与其他事件的 userID（单数）不同——超时是批量结算的。
   */
  private onNoResponse(event: unknown): void {
    const e = this.asRecord(event)
    const list = Array.isArray(e.userIDList)
      ? e.userIDList.map(String)
      : [this.userIdOf(event)].filter(Boolean)
    for (const userId of list) {
      if (userId) this.report(GroupRtcEventType.NO_RESPONSE, userId)
    }
  }

  /** 有人忙线（正在另一通话中） */
  private onLineBusy(event: unknown): void {
    const userId = this.userIdOf(event)
    if (!userId) return
    this.report(GroupRtcEventType.LINE_BUSY, userId)
  }

  /**
   * 本端通话结束（接通后）。带上通话时长，后端可据此校准记录。
   * 上报后清空上下文——本通电话到此为止。
   */
  private onCallEnd(event: unknown): void {
    const e = this.asRecord(event)
    // TRTC 不同版本字段名有差异，按优先级取；单位统一成秒
    const duration = this.num(e.callDuration ?? e.duration ?? e.totalTime)
    this.report(GroupRtcEventType.HANG_UP, this.myId(), { duration })

    // 上报通话结束事件给后端，仅单聊时调用
    const chatId = this.ctx?.chatId
    const roomId = this.ctx?.roomId
    const type = this.ctx?.type
    if (chatId && roomId && type === 1) {
      console.log('通话结束', 'roomId:', roomId, 'duration:', duration)
      hangupCall({
        chatId,
        roomId,
        eventType: TrtcCallStatusCode.CALL_ENDED
      }).catch((err) => {
        console.warn('[GroupSync] 上报通话结束事件失败：', err)
      })
    }

    this.finish()
  }

  /**
   * 通话未接通即结束：全员拒接 / 全员超时 / 主叫在接通前取消。
   * 与 HANG_UP 分开上报，后端据此把记录落成「未接通」而非「通话时长 0 秒」。
   */
  private onNotConnected(event: unknown): void {
    void event
    this.report(GroupRtcEventType.NOT_CONNECTED, this.myId())
    this.finish()
  }

  /** 通话中有人邀请了新成员：通话内所有人都会收到，用于把新成员补进参与者名单 */
  private onUserInviting(event: unknown): void {
    const userId = this.userIdOf(event)
    if (!userId) return
    this.report(GroupRtcEventType.INVITE, userId)
  }

  // ---------- 内部工具 ----------

  /** 通话结束：清空上下文与去重集合，为下一通电话让路 */
  private finish(): void {
    this.ctx = null
    this.reported.clear()
  }

  /**
   * 发送一条同步帧到后端。
   * 无上下文时直接丢弃——没有 messageId/callId 的上报后端无法归属，发了也是脏数据。
   */
  private report(
    eventType: GroupRtcEventType,
    targetId: string,
    extra?: { duration?: number; userIds?: string[] },
  ): void {
    const ctx = this.ctx
    if (!ctx) {
      console.warn('[GroupSync] 无通话上下文，丢弃事件：', eventType, targetId)
      return
    }
    // 关联键全空时后端无从归属，同样丢弃
    if (!ctx.messageId && !ctx.callId) {
      console.warn('[GroupSync] 缺少 messageId 与 callId，丢弃事件：', eventType)
      return
    }

    // 本端去重：同一 (事件, 对象) 只报一次。
    // duration 类事件（HANG_UP）不参与去重键，因为它天然只发生一次。
    const fingerprint = `${ctx.messageId || ctx.callId}:${eventType}:${targetId}`
    if (this.reported.has(fingerprint)) return
    this.reported.add(fingerprint)

    const payload: LinkRtcGroupCall = {
      sndId: this.myId(),
      targetId,
      chatId: ctx.chatId,
      groupId: ctx.groupId,
      messageId: ctx.messageId,
      eventType,
      mediaType: ctx.mediaType,
      roomId: ctx.roomId,
      callId: ctx.callId,
      userIds: extra?.userIds ?? [],
      duration: extra?.duration ?? 0,
      timestamp: Date.now(),
    }

    console.log('[GroupSync] 上报：', GroupRtcEventType[eventType], payload)
    tcpClient.sendBinary(encodePackJson(EventType.RTC_GROUP_CALL, payload))
  }

  /** 当前登录用户 ID */
  private myId(): string {
    return getAuthCredentials()?.userId ?? ''
  }

  /** 把事件 payload 归一成对象（引擎内部 analyzeEventData 等价于 event || {}） */
  private asRecord(event: unknown): Record<string, unknown> {
    return (event ?? {}) as Record<string, unknown>
  }

  /** 从事件里取被操作的用户 ID（引擎统一用 userID 字段） */
  private userIdOf(event: unknown): string {
    const e = this.asRecord(event)
    return this.str(e.userID ?? e.userId)
  }

  /** 解析 TRTC 透传的 userData */
  private parseUserData(raw: unknown): GroupCallUserData | null {
    const s = this.str(raw)
    if (!s) return null
    try {
      const d = JSON.parse(s) as Partial<GroupCallUserData>
      if (!d || typeof d.messageId !== 'string' || !d.messageId) return null
      return {
        messageId: d.messageId,
        chatId: typeof d.chatId === 'string' ? d.chatId : '',
        groupId: typeof d.groupId === 'string' ? d.groupId : '',
        mediaType: typeof d.mediaType === 'number' ? d.mediaType : RtcMediaType.VIDEO,
      }
    } catch (err) {
      console.warn('[GroupSync] userData 解析失败：', err)
      return null
    }
  }

  /**
   * TRTC 的媒体类型（CallMediaType: AUDIO=1 VIDEO=2）
   * 转成我们的 RtcMediaType（VOICE=0 VIDEO=1）。
   */
  private mediaTypeOf(v: unknown): number {
    return this.num(v) === 1 ? RtcMediaType.VOICE : RtcMediaType.VIDEO
  }

  private str(v: unknown): string {
    return v == null ? '' : String(v)
  }

  private num(v: unknown): number {
    const n = typeof v === 'number' ? v : Number(v)
    return Number.isFinite(n) ? n : 0
  }
}

/** 全局唯一的群通话同步器 */
export const groupCallSync = new GroupCallSync()
