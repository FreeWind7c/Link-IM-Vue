import { TUICallKitAPI, CallMediaType } from '@trtc/calls-uikit-vue'
import { getRtcUserSig, hangupCall, TrtcCallStatusCode } from '@/api/rtc'
import { groupCallSync } from '@/tcp/rtc/groupCallSync'
import { GROUP_CALL_TIMEOUT_SEC } from '@/model/entity/LinkRtcGroupCall'
import { RtcMediaType } from '@/model/entity/LinkRTCCall'

/**
 * TRTC 管理器：用于所有音视频通话（单聊和群聊）。
 *
 * ── init() 到底做了什么 ──
 * TUICallKitAPI.init() 一次性做了两件事：
 *  1. 创建并登录一个**腾讯云 IM（chat）实例** —— 呼叫/接听/拒接的信令走它；
 *  2. 初始化 TRTC 引擎 —— 真正的音视频流走它。
 * 所以即使你没有显式接入腾讯云 IM，init() 之后浏览器里已经多了一条到腾讯的
 * WebSocket 长连接（可在 DevTools → Network → WS 看到）。这也是为什么
 * 后端感知不到通话的发生，必须由 groupCallSync 事后上报。
 *
 * 由此产生「双长连接」：一条到我们自己的 Netty，一条到腾讯 IM。
 * 两者的在线状态互相独立且可能不一致——用户可能在我方 session 里在线，
 * 但腾讯 IM 侧已掉线（呼不通）。因此通话记录应以 TRTC 事件为准，
 * 不要用我方的在线状态去推断通话是否可达。
 */

/**
 * 兜底 SDKAppID：仅当后端返回的 sdkAppId 缺失时使用。
 * 正常情况下这个值由后端随 userSig 一起下发（配置在 link.trtc.sdk-app-id）。
 * SDKAppID 本身不是机密（前端运行时必然可见），放在这里没有安全问题——
 * 有安全问题的是 SecretKey，它只存在于后端。
 */
const ENV_SDK_APP_ID = Number(import.meta.env.VITE_TRTC_SDK_APP_ID) || 0

class TRTCManager {
  private initialized = false
  private currentUserId = ''
  /** init() 的进行中 Promise，避免并发调用重复初始化 */
  private initTask: Promise<void> | null = null
  /** hangup 是否已打过补丁，避免重复包装（多次 init 会套娃） */
  private hangupPatched = false

  /**
   * 初始化 TRTC（用户登录后调用一次）。
   * 并发调用安全：同一时刻只会真正初始化一次。
   * @param userId 当前用户 ID（必须与我方用户体系一致，这样上报的 userId 可直接落库）
   */
  async init(userId: string): Promise<void> {
    if (this.initialized && this.currentUserId === userId) return
    // 已有初始化在途：复用同一个 Promise，避免并发重复登录
    if (this.initTask) return this.initTask

    this.initTask = this.doInit(userId).finally(() => {
      this.initTask = null
    })
    return this.initTask
  }

  private async doInit(userId: string): Promise<void> {
    // 切换用户：先销毁旧实例，否则旧的 IM 登录态会残留
    if (this.initialized && this.currentUserId !== userId) {
      await this.destroy()
    }

    const { sdkAppId, userSig } = await this.fetchCredential(userId)

    // 在初始化前拦截腾讯云的日志输出
    this.suppressTrtcLogs()

    await TUICallKitAPI.init({ userID: userId, userSig, SDKAppID: sdkAppId })

    // 关闭 TRTC 日志输出
    try {
      TUICallKitAPI.setLogLevel(4) // 0=VERBOSE 1=DEBUG 2=INFO 3=WARN 4=ERROR 5=NONE
    } catch (err) {
      console.warn('[TRTC] 设置日志级别失败：', err)
    }

    this.initialized = true
    this.currentUserId = userId

    // 绑定事件监听，把 TRTC 侧发生的事实同步给我方后端。
    // 必须在 init() 之后——引擎实例此时才存在。
    try {
      groupCallSync.bind(TUICallKitAPI.getTUICallEngineInstance())
    } catch (err) {
      // 同步层挂了不该影响通话本身：通话照常，只是后端少了通话记录
      console.error('[TRTC] 绑定同步层失败，通话可用但不会产生通话记录：', err)
    }

    // 给 hangup 打补丁，拦截主动挂断（含 UIKit 自带按钮）
    this.patchHangup()

    console.log('[TRTC] 初始化成功:', userId)
  }

  /**
   * 给 TUICallKitAPI.hangup 打补丁：调用前打印"主动挂断"并上报给后端。
   * UIKit 自带的挂断按钮和我们自己的 hangup() 走的是同一个单例方法，
   * 所以这里包一次就能同时拦住两条路。
   */
  private patchHangup(): void {
    if (this.hangupPatched) return
    const original = TUICallKitAPI.hangup.bind(TUICallKitAPI)
    TUICallKitAPI.hangup = async function patchedHangup() {
      const roomId = groupCallSync.getRoomId()
      const chatId = groupCallSync.getChatId()
      const type = groupCallSync.getType()
      console.log('主动挂断', 'roomId:', roomId, 'type:', type)

      // 上报主动取消/挂断事件给后端，仅单聊时调用
      if (chatId && roomId && type === 1) {
        hangupCall({
          chatId,
          roomId,
          eventType: TrtcCallStatusCode.CANCEL
        }).catch((err) => {
          console.warn('[TRTC] 上报主动挂断事件失败：', err)
        })
      }

      return original()
    }
    this.hangupPatched = true
  }

  /**
   * 拦截腾讯云 TRTC/IM 的日志输出。
   * 这些日志来自 SDK 内部，无法通过配置关闭，只能在 console 层面过滤。
   */
  private suppressTrtcLogs(): void {
    const originalLog = console.log
    const originalWarn = console.warn
    const originalInfo = console.info

    const trtcKeywords = [
      'LiteChat',
      'tuikit engine',
      '[ExitDetection]',
      'TUICallEngine',
      'TUICallKit',
      'call_manager',
      'account_manager',
      'im_event_channel',
    ]

    const shouldSuppress = (args: unknown[]): boolean => {
      const msg = args.join(' ')
      return trtcKeywords.some((keyword) => msg.includes(keyword))
    }

    console.log = (...args: unknown[]) => {
      if (!shouldSuppress(args)) originalLog.apply(console, args)
    }

    console.warn = (...args: unknown[]) => {
      if (!shouldSuppress(args)) originalWarn.apply(console, args)
    }

    console.info = (...args: unknown[]) => {
      if (!shouldSuppress(args)) originalInfo.apply(console, args)
    }
  }

  /**
   * 取 TRTC 登录凭证：向后端 /rtc/user-sig 请求签发。
   *
   * 前端不参与签名，也不持有 SecretKey——身份由网关从 JWT 解出并透传给后端，
   * 后端据此签发。失败时直接抛错，不做本地兜底：
   * 前端能签出的凭证必然意味着密钥泄露在前端，那比"通话不可用"严重得多。
   */
  private async fetchCredential(userId: string): Promise<{ sdkAppId: number; userSig: string }> {
    const res = await getRtcUserSig()
    const body = res.data

    if (body?.code !== 200 || !body.data?.userSig) {
      throw new Error(body?.msg || '后端未返回有效的 userSig')
    }

    const d = body.data
    // 后端签发的身份必须与本端登录用户一致。不一致说明登录态串了，
    // 此时若继续 init()，本端会以别人的身份登录腾讯云 IM——
    // 能接到对方的来电、以对方名义发起通话，必须直接失败。
    if (d.userId && d.userId !== userId) {
      throw new Error(`凭证用户不匹配：期望 ${userId}，实际 ${d.userId}`)
    }

    const sdkAppId = d.sdkAppId || ENV_SDK_APP_ID
    if (!sdkAppId) {
      throw new Error('未获取到 SDKAppID，请检查后端 link.trtc.sdk-app-id 配置')
    }
    return { sdkAppId, userSig: d.userSig }
  }

  /**
   * 发起单聊通话。
   *
   * @param userId     被叫用户 ID
   * @param type       视频或语音
   * @param chatId     会话 ID
   * @param messageId  本次通话的消息 ID
   * @param roomId     房间号（从后端 /start-call 获取）
   */
  async callSingle(
    userId: string,
    type: 'video' | 'voice',
    chatId: string,
    messageId: string,
    roomId: string,
  ): Promise<void> {
    if (!this.initialized) throw new Error('[TRTC] 未初始化，请先调用 init()')
    if (!userId) throw new Error('[TRTC] 被叫用户 ID 不能为空')

    const mediaType = type === 'video' ? RtcMediaType.VIDEO : RtcMediaType.VOICE

    // 单聊没有 groupId，传空串；登记上下文并上报 CALL
    const userData = groupCallSync.startAsCaller(messageId, chatId, '', mediaType, [userId], roomId, 1)

    await TUICallKitAPI.calls({
      userIDList: [userId],
      type: type === 'video' ? CallMediaType.VIDEO : CallMediaType.AUDIO,
      strRoomID: roomId,
      userData,
      timeout: 30, // 单聊超时30秒
    })

    console.log('[TRTC] 发起单聊通话:', { userId, type, messageId, roomId })
  }

  /**
   * 发起群组通话。
   *
   * 关键点：把 messageId 通过 TRTC 的 userData 透传给所有被叫，
   * 使三端的状态上报能落到**同一条通话记录**上。不这么做的话，
   * 被叫端无从得知我方的 messageId，后端就只能靠时间窗口猜关联，很不可靠。
   *
   * @param userIDList 被叫用户 ID 列表（不含自己）
   * @param type       视频或语音
   * @param chatId     群会话 ID
   * @param groupId    群 ID
   * @param messageId  本次通话的消息 ID（由调用方生成，贯穿整通通话）
   * @param roomId     房间号（从后端获取，同一群使用同一房间号避免 multi group 限制）
   */
  async callGroup(
    userIDList: string[],
    type: 'video' | 'voice',
    chatId: string,
    groupId: string,
    messageId: string,
    roomId: string,
  ): Promise<void> {
    if (!this.initialized) throw new Error('[TRTC] 未初始化，请先调用 init()')
    if (userIDList.length === 0) throw new Error('[TRTC] 被叫用户列表不能为空')

    const mediaType = type === 'video' ? RtcMediaType.VIDEO : RtcMediaType.VOICE

    // 先登记上下文并上报 CALL，再真正拨号：
    // 这样即使 calls() 失败，后端也已有记录，随后的 NOT_CONNECTED 会把它更新为未接通。
    const userData = groupCallSync.startAsCaller(messageId, chatId, groupId, mediaType, userIDList, roomId, 2)

    await TUICallKitAPI.calls({
      userIDList,
      type: type === 'video' ? CallMediaType.VIDEO : CallMediaType.AUDIO,
      strRoomID: roomId,
      userData,
      timeout: GROUP_CALL_TIMEOUT_SEC,
    })

    console.log('[TRTC] 发起群组通话:', { userIDList, type, messageId, roomId })
  }

  /**
   * 通话中邀请新成员加入。
   * 通话内所有人都会收到 onUserInviting 事件，由同步层上报给后端补名单。
   */
  async inviteUser(userIDList: string[]): Promise<void> {
    if (!this.initialized) throw new Error('[TRTC] 未初始化')
    if (userIDList.length === 0) return
    await TUICallKitAPI.inviteUser({ userIDList })
  }

  /** 加入已有的群组通话 */
  async join(callId: string): Promise<void> {
    if (!this.initialized) throw new Error('[TRTC] 未初始化，请先调用 init()')
    await TUICallKitAPI.join({ callId })
  }

  /**
   * 主动挂断当前通话。
   * 用于「界面被销毁但通话还活着」的场景（如用户在通话页按了浏览器后退）——
   * 不挂断的话，音视频流会在没有任何界面的情况下继续跑，用户既看不见也关不掉。
   */
  async hangup(): Promise<void> {
    if (!this.initialized) return
    try {
      await TUICallKitAPI.hangup()
    } catch (err) {
      // 通话可能已经自然结束，此时挂断会报错，属正常情况
      console.warn('[TRTC] 挂断失败（通话可能已结束）：', err)
    }
  }

  /** 设置在通话界面展示的昵称与头像（可选，建议登录后调一次） */
  async setSelfInfo(nickName: string, avatar?: string): Promise<void> {
    if (!this.initialized) return
    await TUICallKitAPI.setSelfInfo({ nickName, avatar: avatar || '' })
  }

  /** 启用/关闭悬浮窗 */
  enableFloatWindow(enable: boolean): void {
    if (!this.initialized) return
    TUICallKitAPI.enableFloatWindow(enable)
  }

  /**
   * 销毁 TRTC（登出时调用）：解绑同步层并登出腾讯云 IM。
   * 不销毁的话，IM 长连接会一直挂着，换账号登录会串号。
   */
  async destroy(): Promise<void> {
    groupCallSync.unbind()
    if (!this.initialized) return
    try {
      await TUICallKitAPI.destroyed()
    } catch (err) {
      console.warn('[TRTC] 销毁失败：', err)
    }
    this.initialized = false
    this.currentUserId = ''
  }

  isInitialized(): boolean {
    return this.initialized
  }

  getCurrentUserId(): string {
    return this.currentUserId
  }
}

export const trtcManager = new TRTCManager()
