/**
 * WebSocket 长连接客户端
 *
 * 说明：浏览器环境无法建立原始 TCP 连接，前端与后端做实时长连接的标准方案是 WebSocket
 *（底层同样基于 TCP，全双工）。本文件封装了连接管理、自动重连、心跳保活与消息订阅。
 */

import { decodePack, encodeHeartbeat, encodePackJson } from '@/tcp/protocol'
import { EventType } from '@/enum/EventType'
import { getAuthCredentials } from '@/tcp/auth'

export type SocketStatus = 'connecting' | 'open' | 'closing' | 'closed' | 'reconnecting'

/**
 * 重连前置校验的结果：
 *  - 'ok'    校验通过，发起本次重连；
 *  - 'retry' 这次说不准（网络还没恢复、接口报错），不连，但按退避继续排下一次；
 *  - 'stop'  确定不该再连（登录态已失效），彻底停止重连。
 */
export type ReconnectDecision = 'ok' | 'retry' | 'stop'

/** 通用消息结构，按需与后端约定 */
export interface SocketMessage<T = unknown> {
  type: string
  data?: T
  [key: string]: unknown
}

export interface TcpClientOptions {
  /** 服务端地址，如 ws://127.0.0.1:8080/ws 或 wss://example.com/ws */
  url: string
  /** 子协议 */
  protocols?: string | string[]
  /** 是否自动重连，默认 true */
  autoReconnect?: boolean
  /** 重连基础间隔(ms)，默认 1000，采用指数退避 */
  reconnectInterval?: number
  /** 重连间隔上限(ms)，默认 30000 */
  maxReconnectInterval?: number
  /** 最大重连次数，默认 Infinity（不限制） */
  maxReconnectAttempts?: number
  /** 心跳间隔(ms)，默认 5000；设为 0 关闭心跳 */
  heartbeatInterval?: number
  /**
   * 连续多少次心跳未收到任何回包(ACK/任意帧)就判定连接死亡并强制重连，默认 3。
   * 配合 5s 间隔：t=5/10/15 各发一次均无回包，t=20 这一拍触发判死，
   * 即对端约 20s 完全静默才判死（比后端 18s 略宽，作为半开连接的兜底）。
   */
  maxMissedHeartbeats?: number
  /**
   * 心跳消息。可传固定内容，或传一个工厂函数（每次心跳调用以生成最新帧，
   * 适合二进制帧场景）。默认 { type: 'ping' }。
   */
  heartbeatMessage?: HeartbeatPayload | (() => HeartbeatPayload)
  /**
   * 连接建立后、启动心跳前的钩子。常用于发送认证(LOGIN)帧。
   * 每次连接(含重连)成功都会调用，因此认证会在每次建连时自动重发。
   * 可返回 Promise，client 会等其完成后再开始心跳。
   */
  onOpen?: (client: TcpClient) => void | Promise<void>
  /**
   * 重连前的校验钩子。每次「准备发起重连」时调用（首次 connect() 不走这里）。
   * 用于在重连前先确认登录态还有效，避免拿废 token 连上去反而把别的端顶掉。
   * 返回值语义见 {@link ReconnectDecision}。
   */
  beforeReconnect?: (client: TcpClient) => ReconnectDecision | Promise<ReconnectDecision>
}

type HeartbeatPayload = SocketMessage | string | ArrayBuffer | ArrayBufferView<ArrayBuffer>

type Listener<T = unknown> = (data: T, raw: SocketMessage) => void
type StatusListener = (status: SocketStatus) => void

export class TcpClient {
  private ws: WebSocket | null = null
  private readonly options: Required<Omit<TcpClientOptions, 'protocols'>> &
    Pick<TcpClientOptions, 'protocols'>

  private status: SocketStatus = 'closed'
  private reconnectAttempts = 0
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null
  /** 心跳节拍 Worker（后台标签页不被节流）；创建失败时回退到 setInterval */
  private heartbeatWorker: Worker | null = null
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  /** 连续未收到回包的心跳次数；收到任意帧归零 */
  private missedHeartbeats = 0
  /** 连接未就绪时，待发送的消息缓冲 */
  private sendQueue: Array<string | ArrayBuffer | ArrayBufferView<ArrayBuffer>> = []
  /** 主动关闭标记，避免触发自动重连 */
  private manualClose = false

  // 按消息 type 订阅
  private listeners = new Map<string, Set<Listener>>()
  // 通配订阅（收到任意消息都会触发）
  private anyListeners = new Set<Listener>()
  // 连接状态订阅
  private statusListeners = new Set<StatusListener>()

  constructor(options: TcpClientOptions) {
    this.options = {
      autoReconnect: true,
      reconnectInterval: 1000,
      maxReconnectInterval: 30000,
      maxReconnectAttempts: Infinity,
      heartbeatInterval: 5000,
      maxMissedHeartbeats: 3,
      heartbeatMessage: { type: 'ping' },
      onOpen: () => {},
      beforeReconnect: () => 'ok',
      ...options,
    }
  }

  /** 当前连接状态 */
  get currentStatus(): SocketStatus {
    return this.status
  }

  get isConnected(): boolean {
    return this.ws?.readyState === WebSocket.OPEN
  }

  /** 建立连接 */
  connect(): void  {
    const t = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      console.log(`[TcpClient] connect() 被调用但已存在连接(readyState=${this.ws.readyState})，忽略 @${t}`)
      return
    }
    console.log(`[TcpClient] connect() 发起新连接 @${t}`)

    this.manualClose = false
    this.setStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting')

    try {
        console.log(this.options.url)
      this.ws = new WebSocket(this.options.url, this.options.protocols)
      // 二进制协议：收到的二进制帧以 ArrayBuffer 形式返回（默认是 Blob）
      this.ws.binaryType = 'arraybuffer'
    } catch (err) {
      console.error('[TcpClient] 创建连接失败：', err)
      this.scheduleReconnect()
      return
    }

    this.ws.onopen = this.handleOpen
    this.ws.onmessage = this.handleMessage
    this.ws.onclose = this.handleClose
    this.ws.onerror = this.handleError
  }

  /** 主动关闭连接（不会触发自动重连） */
  close(code?: number, reason?: string): void {
    this.manualClose = true
    this.clearTimers()
    if (this.ws) {
      this.setStatus('closing')
      this.ws.close(code, reason)
    }
  }

  /**
   * 发送消息。支持 JSON 对象、字符串、二进制（ArrayBuffer / TypedArray）。
   * 连接未就绪时会进入缓冲队列，连接成功后自动补发。
   * @returns 是否已立即发出
   */
  send(message: SocketMessage | string | ArrayBuffer | ArrayBufferView<ArrayBuffer>): boolean {
    const payload = this.normalize(message)
    if (this.isConnected) {
      this.ws!.send(payload as string | ArrayBuffer | ArrayBufferView<ArrayBuffer>)
      return true
    }
    this.sendQueue.push(payload)
    return false
  }

  /** 发送二进制帧（PackData 等），等价于 send(ArrayBuffer) */
  sendBinary(buffer: ArrayBuffer | ArrayBufferView<ArrayBuffer>): boolean {
    return this.send(buffer)
  }

  /**
   * 丢弃尚未发出的缓冲帧。
   * 登出/被顶下线时必须调用：否则这些帧会一直躺在队列里，等下次连上（可能已是
   * 另一个账号）时被 flushQueue 补发出去，造成串号。
   */
  clearSendQueue(): void {
    this.sendQueue = []
  }

  private normalize(
    message: SocketMessage | string | ArrayBuffer | ArrayBufferView<ArrayBuffer>,
  ): string | ArrayBuffer | ArrayBufferView<ArrayBuffer> {
    if (typeof message === 'string') return message
    if (message instanceof ArrayBuffer || ArrayBuffer.isView(message)) return message
    return JSON.stringify(message)
  }

  /** 订阅指定 type 的消息，返回取消订阅函数 */
  on<T = unknown>(type: string, listener: Listener<T>): () => void {
    let set = this.listeners.get(type)
    if (!set) {
      set = new Set()
      this.listeners.set(type, set)
    }
    set.add(listener as Listener)
    return () => this.off(type, listener)
  }

  /** 取消订阅 */
  off<T = unknown>(type: string, listener: Listener<T>): void {
    this.listeners.get(type)?.delete(listener as Listener)
  }

  /** 订阅全部消息，返回取消订阅函数 */
  onMessage<T = unknown>(listener: Listener<T>): () => void {
    this.anyListeners.add(listener as Listener)
    return () => this.anyListeners.delete(listener as Listener)
  }

  /** 订阅连接状态变化，返回取消订阅函数 */
  onStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener)
    return () => this.statusListeners.delete(listener)
  }

  /** 销毁客户端，清理所有定时器与订阅 */
  destroy(): void {
    this.close()
    this.listeners.clear()
    this.anyListeners.clear()
    this.statusListeners.clear()
    this.sendQueue = []
  }

  // ---------- 内部事件处理（箭头函数绑定 this） ----------

  private handleOpen = async () => {
    this.reconnectAttempts = 0
    this.setStatus('open')

    // 1. 先发认证(LOGIN)等连接初始化帧；每次建连(含重连)都会执行
    try {
      await this.options.onOpen(this)
    } catch (err) {
      console.error('[TcpClient] onOpen 回调出错：', err)
    }

    // 连接可能在 await 期间已断开，确认仍然在线再继续
    if (!this.isConnected) return

    // 2. 补发认证之后排队的业务消息
    this.flushQueue()

    // 3. 最后启动心跳
    this.startHeartbeat()
  }

  private handleMessage = (event: MessageEvent) => {
    // 收到任意帧都说明对端存活，心跳未确认计数归零
    this.missedHeartbeats = 0

    let msg: SocketMessage
    if (typeof event.data === 'string') {
      try {
        msg = JSON.parse(event.data)
      } catch {
        // 非 JSON，按纯文本封装
        msg = { type: 'message', data: event.data }
      }
    } else if (event.data instanceof ArrayBuffer) {
      // 二进制 PackData：解析头部，按 EventType 名称分发
      try {
        const pack = decodePack(event.data)
        const name = EventType[pack.action] // 数值 → 枚举名，如 'ACK'、'DEFAULT_MESSAGE'
        msg = {
          type: name ?? 'binary',
          action: pack.action,
          data: pack.body,
          magic: pack.magic,
        }
      } catch (err) {
        console.warn('[TcpClient] 二进制帧解析失败，原样透传：', err)
        msg = { type: 'binary', data: event.data }
      }
    } else {
      // Blob 等其它类型，原样透传
      msg = { type: 'binary', data: event.data }
    }

    const type = typeof msg.type === 'string' ? msg.type : 'message'

    // 诊断日志：打印收到的每一帧（含心跳 pong），用于确认对端是否回包
    const recvTime = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    if (msg.action === EventType.HEARTBEAT) {
      console.log(`[TcpClient] 收到心跳(pong): ${recvTime}`)
    }
    if (typeof msg.action === 'number') {
      // console.log(`收到帧: ${recvTime} type=${type}(0x${msg.action.toString(16)})`)
    } else {
      // console.log(`收到帧: ${recvTime} type=${type}`, msg.data)
    }

    this.listeners.get(type)?.forEach((fn) => fn(msg.data, msg))
    this.anyListeners.forEach((fn) => fn(msg.data, msg))
  }

  private handleClose = (event: CloseEvent) => {
    const t = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    console.warn(
      `[TcpClient] 连接关闭: ${t} code=${event.code} reason="${event.reason}" wasClean=${event.wasClean} manualClose=${this.manualClose}`,
    )
    this.clearHeartbeat()
    this.ws = null
    this.setStatus('closed')
    if (!this.manualClose && this.options.autoReconnect) {
      this.scheduleReconnect()
    }
  }

  private handleError = (event: Event) => {
    console.error('[TcpClient] 连接出错：', event)
    // onerror 后通常紧跟 onclose，由 onclose 统一处理重连
  }

  // ---------- 内部工具方法 ----------

  private setStatus(status: SocketStatus) {
    if (this.status === status) return
    this.status = status
    this.statusListeners.forEach((fn) => fn(status))
  }

  private flushQueue() {
    if (!this.isConnected) return
    while (this.sendQueue.length) {
      const payload = this.sendQueue.shift()!
      this.ws!.send(payload)
    }
  }

  private startHeartbeat() {
    if (this.options.heartbeatInterval <= 0) return
    this.clearHeartbeat()
    this.missedHeartbeats = 0

    // 优先用 Worker 驱动节拍（后台标签页不被节流）；创建失败回退到 setInterval
    try {
      this.heartbeatWorker = new Worker(
        new URL('./heartbeat.worker.ts', import.meta.url),
        { type: 'module' },
      )
      this.heartbeatWorker.onmessage = (e: MessageEvent) => {
        if ((e.data as { type?: string }).type === 'tick') this.heartbeatTick()
      }
      this.heartbeatWorker.postMessage({ type: 'start', interval: this.options.heartbeatInterval })
    } catch (err) {
      console.warn('[TcpClient] 心跳 Worker 创建失败，回退到 setInterval（后台可能被节流）：', err)
      this.heartbeatWorker = null
      this.heartbeatTimer = setInterval(() => this.heartbeatTick(), this.options.heartbeatInterval)
    }
  }

  /** 单次心跳节拍：检测判死 → 发送心跳。由 Worker tick 或 setInterval 回退调用 */
  private heartbeatTick() {
    if (!this.isConnected) return

    const ackCheckEnabled = this.options.maxMissedHeartbeats > 0

    // 仅在开启检测时：连续多次心跳没收到任何回包 → 判定连接死亡
    if (ackCheckEnabled && this.missedHeartbeats >= this.options.maxMissedHeartbeats) {
      console.error(
        `[TcpClient] 心跳超时：连续 ${this.missedHeartbeats} 次未收到回包，判定连接死亡，强制重连`,
      )
      this.forceReconnect()
      return
    }

    const hb = this.options.heartbeatMessage
    const payload = typeof hb === 'function' ? hb() : hb
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false })
    // console.log('发送心跳:', time)
    this.send(payload)

    // 记一次"待确认"，收到任意回包会在 handleMessage 里清零
    if (ackCheckEnabled) this.missedHeartbeats += 1
  }

  /** 主动丢弃当前连接并触发自动重连（用于心跳判死） */
  private forceReconnect() {
    this.clearHeartbeat()
    if (this.ws) {
      // 关掉旧 socket，但不设 manualClose，让 onclose 走自动重连
      const old = this.ws
      this.ws.onopen = this.ws.onmessage = this.ws.onerror = null
      this.ws.onclose = null
      this.ws = null
      try {
        old.close()
      } catch {
        /* ignore */
      }
    }
    this.setStatus('closed')
    if (this.options.autoReconnect) this.scheduleReconnect()
  }

  private clearHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer)
      this.heartbeatTimer = null
    }
    if (this.heartbeatWorker) {
      this.heartbeatWorker.postMessage({ type: 'stop' })
      this.heartbeatWorker.terminate()
      this.heartbeatWorker = null
    }
  }

  private scheduleReconnect() {
    if (this.reconnectAttempts >= this.options.maxReconnectAttempts) {
      console.warn('[TcpClient] 已达最大重连次数，停止重连')
      return
    }
    this.reconnectAttempts += 1

    // 指数退避：interval * 2^(n-1)，不超过上限
    const delay = Math.min(
      this.options.reconnectInterval * 2 ** (this.reconnectAttempts - 1),
      this.options.maxReconnectInterval,
    )

    this.setStatus('reconnecting')
    this.reconnectTimer = setTimeout(() => void this.tryReconnect(), delay)
  }

  /**
   * 退避时间到，真正发起重连前先过一遍 beforeReconnect 校验。
   * 只有明确通过才连；说不准就按退避重排；确定失效就彻底停下。
   */
  private async tryReconnect() {
    this.reconnectTimer = null

    let decision: ReconnectDecision = 'ok'
    try {
      decision = await this.options.beforeReconnect(this)
    } catch (err) {
      // 校验本身抛错：当作「说不准」，不连但继续排队重试。
      // 绝不能在这里放行——网络刚恢复时校验失败的概率最高，一旦放行就会拿着可能已作废的
      // token 连上去，把别处新登录的那一端顶掉。
      console.error('[TcpClient] 重连前校验出错，稍后重试：', err)
      decision = 'retry'
    }

    if (decision === 'stop') {
      console.warn('[TcpClient] 重连前校验判定登录态失效，停止重连')
      this.setStatus('closed')
      return
    }

    if (decision === 'retry') {
      // 校验期间可能已被主动关闭（如已走下线清理），那就别再排了
      if (this.manualClose) return
      console.warn('[TcpClient] 重连前校验暂不可用，按退避重排下一次')
      this.scheduleReconnect()
      return
    }

    // 校验是异步的，这期间可能已被主动关闭或已经连上
    if (this.manualClose || this.isConnected) return

    this.connect()
  }

  private clearTimers() {
    this.clearHeartbeat()
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer)
      this.reconnectTimer = null
    }
  }
}

/**
 * 默认单例客户端。
 * 通过 VITE_WS_URL 环境变量配置地址，未配置时回退到本地默认值。
 * 用法：
 *   import { tcpClient } from '@/tcp/client'
 *   tcpClient.connect()
 *   tcpClient.on('chat', (data) => { ... })
 *   tcpClient.send({ type: 'chat', data: { text: 'hi' } })
 */
const WS_URL = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`

export const tcpClient = new TcpClient({
  url: WS_URL,
  // 连接建立后先发认证(LOGIN)帧，再启动心跳。
  // 每次建连(登录、刷新重连、心跳判死重连)都会执行，保证连上即认证。
  onOpen: (client) => {
    const cred = getAuthCredentials()
    if (!cred) {
      console.warn('[认证] 未找到本地凭据，跳过 LOGIN（请先登录）')
      return
    }
    // body 对应 Java 版 { userId, token }，action = LOGIN(0x1001)
    const frame = encodePackJson(EventType.LOGIN, cred)

    // 打印完整的 PackData（包括头部 + body 的全部二进制数据）
    const view = new DataView(frame)
    const magic = view.getUint16(0, false)
    const action = view.getUint16(2, false)
    const length = view.getUint32(4, false)
    const fullPackData = new Uint8Array(frame)
    const bodyBytes = new Uint8Array(frame, 8, length)
    const bodyText = new TextDecoder().decode(bodyBytes)
    client.sendBinary(frame)
    console.log('[认证] 已发送 LOGIN 帧')
  },
  // 重连前置校验：息屏/切后台期间服务端登录态可能已经没了（心跳超时被摘、被顶下线、
  // token 过期），此时本地 token 已是废的。所以每次重连**之前**先用 HTTP 问一次服务端，
  // 失效就直接清数据回登录页、不再连；有效才真正发起 WebSocket 连接。
  // 用动态 import 而非顶部静态导入：forceOffline 的依赖链里有模块反过来引用本文件，
  // 静态导入会形成循环依赖。
  beforeReconnect: async (client) => {
    const { verifyTokenOrOffline } = await import('@/tcp/forceOffline')
    return verifyTokenOrOffline(client)
  },
  // 后端读空闲 6s 触发一次、累计 3 次(18s)无读事件判定心跳死亡。
  // 前端每 5s 发一帧 HEARTBEAT，小于 6s 读空闲 → 后端正常情况下空闲计数不累积。
  heartbeatInterval: 5000,
  heartbeatMessage: () => encodeHeartbeat(),
  // ACK 超时检测：连续 N 次心跳收不到任何回包就判死重连。
  // 后端 LinkHeartbeatEventHandler 收到心跳会回一个 HEARTBEAT(pong)，故开启检测(=3)。
  // 收到任意帧都会在 handleMessage 里重置计数，所以正常回包时永远不会误判。
  maxMissedHeartbeats: 3,
})

export default tcpClient

// 全局 ACK 重发器：随单例客户端一起启动。
// 负责「发送前入库 + 每 10s 扫描重发 + 收到 ACK 删除」的可靠投递逻辑。
import { AckResender } from '@/tcp/ackResender'
export const ackResender = new AckResender(tcpClient)
ackResender.start()

// 开发环境热更新（HMR）：模块被替换前，销毁旧的客户端实例。
// 否则旧的 WebSocket + 心跳 + 自动重连会变成"僵尸"继续运行，
// 与新实例争抢后端单设备会话，互相踢下线 → 无限重连/重复登录。
if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    ackResender.stop()
    tcpClient.destroy()
  })
}
