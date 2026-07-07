/**
 * ACK 待确认消息表（IndexedDB 实现）
 *
 * 发送消息时先把消息入库（{消息ID, 重发次数, 下一次重发时间}），再真正发往后端；
 * 收到后端回复的 ACK 后再按消息 ID 把记录删除。配合 {@link AckResender} 的全局定时器
 * 周期性扫描本表，对到期且未确认的消息自动重发。
 *
 * 表里额外保存了 frame（原始二进制帧）与 action，仅用于重发时原样补发，
 * 不影响“消息ID / 重发次数 / 下一次重发时间”这三个核心字段的语义。
 */

/** 数据库名与版本 */
const DB_NAME = 'cc-link'
const DB_VERSION = 1
/** 对象仓库（表）名 */
const STORE_NAME = 'ack_messages'

/** ACK 待确认消息记录 */
export interface AckRecord {
  /** 消息 ID（主键，对应 AbstractMessage.id / 后端 LinkPong.id） */
  id: string
  /** 已重发次数（0 表示首发后尚未重发过） */
  retryCount: number
  /** 下一次重发时间（毫秒时间戳）；当前时间 >= 该值即到期需重发 */
  nextRetryTime: number
  /** 原始二进制帧，重发时原样补发 */
  frame: ArrayBuffer
  /** 协议 action（EventType），仅用于日志/排查 */
  action: number
  /** 重发次数耗尽仍未收到 ACK：标记为失败，保留在库但不再重发 */
  failed?: boolean
}

let dbPromise: Promise<IDBDatabase> | null = null

/** 打开（或创建）数据库，进程内只打开一次 */
function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' })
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

/** 在指定模式下取出对象仓库 */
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

/** 把一次 IDBRequest 包装成 Promise */
function promisify<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

/** 新增/覆盖一条待确认消息 */
export async function putAck(record: AckRecord): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.put(record))
}

/** 按消息 ID 删除一条记录（收到 ACK 时调用） */
export async function deleteAck(id: string): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.delete(id))
}

/** 读取全部待确认记录 */
export async function getAllAcks(): Promise<AckRecord[]> {
  const s = await store('readonly')
  return promisify(s.getAll() as IDBRequest<AckRecord[]>)
}

/** 清空整张表 */
export async function clearAcks(): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.clear())
}
