/**
 * 红包数据表（IndexedDB 实现）
 *
 * 红包作为独立实体存储，与消息分离。消息中只保留 packetId 关联。
 * 红包状态（status、claimantIds）通过 UPDATE_RED_PACKET 事件更新本表，
 * 刷新后从本表加载，不再依赖内存 Map。
 */

import { ref, type Ref } from 'vue'

const DB_NAME = 'cc-link-red-packets'
const DB_VERSION = 1
const STORE_NAME = 'packets'

/** 红包记录（独立存储） */
export interface RedPacketRecord {
  /** 红包 ID（主键） */
  packetId: string
  /** 关联的消息 ID（用于跳转定位） */
  messageId: string
  /** 所属会话 ID */
  chatId: string
  /** 红包总金额 */
  amount: number
  /** 祝福语 */
  blessing: string
  /** 红包总份数 */
  totalCount: number
  /** 红包状态：0=进行中 1=已抢完 2=已过期退款 */
  status: number
  /** 已领取人 ID 列表 */
  claimantIds: string[]
  /** 剩余份数 */
  remainCount?: number
  /** 剩余金额 */
  remainAmount?: number
  /** 发送时间（毫秒时间戳） */
  timestamp: number
}

/**
 * 红包更新通知：响应式计数器，每次红包表更新时递增。
 * 组件通过 watch 这个计数器来触发重新查询。
 */
export const redPacketUpdateTrigger = ref(0)

/** 触发所有组件重新查询红包状态 */
function notifyRedPacketUpdate() {
  redPacketUpdateTrigger.value++
}

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)

    req.onupgradeneeded = (event) => {
      const db = req.result
      // 检查是否需要创建 object store
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const os = db.createObjectStore(STORE_NAME, { keyPath: 'packetId' })
        // 索引：按会话查询红包列表（未来可能需要）
        os.createIndex('chatId', 'chatId', { unique: false })
        // 索引：按消息 ID 查询（用于消息气泡快速关联）
        os.createIndex('messageId', 'messageId', { unique: false })
      }
    }

    req.onsuccess = () => {
      const db = req.result
      // 监听数据库意外关闭
      db.onclose = () => {
        console.warn('[RedPacketDB] 数据库连接已关闭，清除缓存的连接')
        dbPromise = null
      }
      // 监听版本变更（其他标签页升级了数据库）
      db.onversionchange = () => {
        console.warn('[RedPacketDB] 数据库版本变更，关闭当前连接')
        db.close()
        dbPromise = null
      }
      resolve(db)
    }

    req.onerror = () => {
      console.error('[RedPacketDB] 打开数据库失败：', req.error)
      dbPromise = null
      reject(req.error)
    }

    req.onblocked = () => {
      console.warn('[RedPacketDB] 数据库打开被阻塞（其他连接未关闭）')
    }
  })
  return dbPromise
}

function promisify<T = undefined>(req: IDBRequest<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function store(mode: IDBTransactionMode): Promise<IDBObjectStore> {
  try {
    const db = await openDB()
    // 检查数据库连接是否有效
    if (!db.objectStoreNames.contains(STORE_NAME)) {
      throw new Error('Object store not found')
    }
    return db.transaction(STORE_NAME, mode).objectStore(STORE_NAME)
  } catch (err) {
    // 连接失败时清除缓存，下次重新打开
    console.error('[RedPacketDB] 获取 store 失败：', err)
    dbPromise = null
    throw err
  }
}

/**
 * 保存红包记录（收到红包消息时调用）
 * 幂等：主键冲突时覆盖（红包消息可能重复推送）
 */
export async function saveRedPacket(packet: RedPacketRecord): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.put(packet))
  console.log(`[RedPacketDB] 保存红包: ${packet.packetId}, status: ${packet.status}`)
  notifyRedPacketUpdate()
}

/**
 * 获取红包记录
 * @returns 红包记录，不存在时返回 null
 */
export async function getRedPacket(packetId: string): Promise<RedPacketRecord | null> {
  const s = await store('readonly')
  const result = await promisify(s.get(packetId) as IDBRequest<RedPacketRecord | undefined>)
  return result || null
}

/**
 * 更新红包状态（收到 UPDATE_RED_PACKET 事件时调用）
 * @param packetId 红包 ID
 * @param updates 要更新的字段（支持部分更新）
 */
export async function updateRedPacket(
  packetId: string,
  updates: Partial<RedPacketRecord>,
): Promise<RedPacketRecord | null> {
  const s = await store('readwrite')
  const cur = await promisify(s.get(packetId) as IDBRequest<RedPacketRecord | undefined>)
  if (!cur) {
    console.warn(`[RedPacketDB] 红包不存在，无法更新: ${packetId}`)
    return null
  }
  const next = { ...cur, ...updates }
  await promisify(s.put(next))
  console.log(`[RedPacketDB] 更新红包: ${packetId}`, updates)
  notifyRedPacketUpdate()
  return next
}

/**
 * 按会话 ID 查询红包列表（未来功能：红包记录页）
 */
export async function getRedPacketsByChat(chatId: string): Promise<RedPacketRecord[]> {
  const s = await store('readonly')
  const idx = s.index('chatId')
  return promisify(idx.getAll(chatId) as IDBRequest<RedPacketRecord[]>)
}

/**
 * 清空红包表（用户登出时调用）
 */
export async function clearRedPackets(): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.clear())
  console.log('[RedPacketDB] 清空所有红包记录')
}
