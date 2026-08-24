/**
 * 聊天消息队列（IndexedDB 实现）
 *
 * 后端做消息分发：A 发给 B 后，服务端（S）以 EventType.DEFAULT_MESSAGE 把 AbstractMessage
 * 转发给 B。收到后按 chatId 归属到对应会话，先写进本地消息队列（本表），聊天框据此展示。
 * 自己发出的消息也同样入队，保证刷新后历史不丢、收发两端展示一致。
 *
 * 主键为后端消息 ID（AbstractMessage.id），天然去重（重连补推/重发回显不会重复入库）；
 * 以 chatId 建索引，便于按会话拉取。与 ackStore 分库，避免同库多版本协调问题。
 */

const DB_NAME = 'cc-link-messages'
const DB_VERSION = 1
const STORE_NAME = 'messages'

/** 入队的聊天消息记录（对应后端 AbstractMessage 的核心字段 + 展示用衍生字段） */
export interface StoredMessage {
  /** 后端消息 ID（AbstractMessage.id），主键 */
  id: string
  /** 会话 ID（chatId），按此归属会话；建索引 */
  chatId: string
  /** 序列号（后端分配，用于排序） */
  seq: number
  /** 业务消息类型（MessageType：文本 1001、图片 1002…） */
  type: number
  /** 发送者 ID */
  sndId: string
  /** 接收者 ID */
  rcvId: string
  /** 消息状态 */
  state: number
  /** 展示用类型 */
  kind: 'text' | 'image' | 'video' | 'file' | 'notice' | 'system' | 'rtc' | 'redpack'
  /** 展示用文本 */
  text: string
  /** 图片消息：文件 url（kind === 'image' 时有效） */
  imageUrl?: string
  /** 图片消息：同一条消息里的全部图片 url（机器人会话专用，对应 BotMediaData.urls） */
  imageUrls?: string[]
  /** 图片消息：宽（像素） */
  imageWidth?: number
  /** 图片消息：高（像素） */
  imageHeight?: number
  /** 视频消息：文件 url（kind === 'video' 时有效） */
  videoUrl?: string
  /** 文件消息：文件 url（kind === 'file' 时有效） */
  fileUrl?: string
  /** 文件消息：文件名 */
  fileName?: string
  /** 文件消息：文件后缀（如 pdf, docx, zip） */
  fileSuffix?: string
  /** 文件消息：文件大小（字节） */
  fileSize?: number
  /** 通知消息：入群通知数据（kind === 'notice' 时有效） */
  notice?: import('@/entity').NoticeInfo
  /** 系统消息：action + 原始数据体（kind === 'system' 时有效），渲染时按 action 分派 */
  system?: import('@/entity').SystemInfo
  /** 通话记录消息：语音/视频通话数据（kind === 'rtc' 时有效） */
  rtc?: import('@/entity').RtcCallInfo
  /**
   * 红包消息：红包封面数据（kind === 'redpack' 时有效）。
   * status 是入库那一刻的快照，之后由 UPDATE_RED_PACKET(1022) 推送刷新；
   * 点开时仍以 get-red-packet 返回的详情为准。
   */
  redPack?: import('@/entity').RedPackInfo
  /** 文本消息 @提及：结构化列表（name 为昵称快照，渲染兜底用） */
  mentions?: import('@/model/data').LinkMention[]
  /** 文本消息是否 @全体 */
  mentionAll?: boolean
  /** 引用消息：引用别的消息时才有（含后端下发的内容快照），普通消息无 */
  quote?: import('@/entity').MessageQuote
  /** 时间戳（毫秒，用于排序与展示） */
  timestamp: number
  /** 是否本人发出 */
  fromMe: boolean
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const os = db.createObjectStore(STORE_NAME, { keyPath: 'id' })
        os.createIndex('chatId', 'chatId', { unique: false })
      }
    }
    req.onsuccess = () => {
      const db = req.result
      // 连接被意外关闭时清空缓存，下次 openDB 重新打开，避免用到正在关闭/已死的连接。
      db.onclose = () => {
        if (dbPromise) dbPromise = null
      }
      // 其他页签升级版本时主动关闭并清缓存，放行升级，本页下次再重开。
      db.onversionchange = () => {
        db.close()
        dbPromise = null
      }
      resolve(db)
    }
    req.onerror = () => {
      dbPromise = null
      reject(req.error)
    }
  })
  return dbPromise
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const db = await openDB()
  try {
    return db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)
  } catch (err) {
    // 连接正在关闭时开事务会抛 InvalidStateError：丢弃失效连接、重开一次再试。
    if (err instanceof DOMException && err.name === 'InvalidStateError') {
      dbPromise = null
      const fresh = await openDB()
      return fresh.transaction(STORE_NAME, mode).objectStore(STORE_NAME)
    }
    throw err
  }
}

function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** 某条消息是否已入库（按 ID） */
export async function hasMessage(id: string): Promise<boolean> {
  const s = await store('readonly')
  const key = await promisify(s.getKey(id))
  return key !== undefined
}

/**
 * 入队一条消息。主键去重：已存在则覆盖（不会产生重复记录）。
 * @returns 是否为新消息（之前不存在）
 */
export async function appendMessage(msg: StoredMessage): Promise<boolean> {
  const s = await store('readwrite')
  const existed = (await promisify(s.getKey(msg.id))) !== undefined
  await promisify(s.put(msg))
  return !existed
}

/** 按会话拉取全部消息，按时间戳升序排列（seq 作次级排序；自己发出的消息 seq 可能为 0） */
export async function loadMessagesByChat(chatId: string): Promise<StoredMessage[]> {
  const s = await store('readonly')
  const index = s.index('chatId')
  const list = await promisify(index.getAll(chatId) as IDBRequest<StoredMessage[]>)
  return list.sort((a, b) => a.timestamp - b.timestamp || a.seq - b.seq)
}

/** 按 ID 读取一条消息，不存在返回 undefined */
export async function getMessage(id: string): Promise<StoredMessage | undefined> {
  const s = await store('readonly')
  return promisify(s.get(id) as IDBRequest<StoredMessage | undefined>)
}

/**
 * 局部更新一条消息（读出合并后写回）。消息不存在则忽略（返回 null）。
 * 用于收到 ACK 后把自己发出的消息回填后端分配的 seq。
 */
export async function patchMessage(
  id: string,
  patch: Partial<StoredMessage>,
): Promise<StoredMessage | null> {
  const s = await store('readwrite')
  const cur = await promisify(s.get(id) as IDBRequest<StoredMessage | undefined>)
  if (!cur) return null
  const next = { ...cur, ...patch }
  await promisify(s.put(next))
  return next
}

/** 清空整张表 */
export async function clearMessages(): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.clear())
}
