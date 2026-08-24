/**
 * 会话表（IndexedDB 实现）
 *
 * 前端本地维护一张会话表，结构对应后端 LinkChatInfoVO（owner 私有的收件箱会话）。
 * 聊天栏的会话列表从本表读取并渲染；登录/刷新时用 /chat/pull-chat 的结果 upsert 进来，
 * 之后的实时变更（自己发消息收到 ACK、收到对方消息、进入/离开会话）直接改本表，保证：
 *   - 刷新后会话列表、未读数、已读位点不丢；
 *   - 未读数可由 lastMsgSeq - lastReadSeq 稳定推导，无需每次查消息表。
 *
 * 主键为 chatId（owner 唯一确定后，chatId 即可唯一定位一条会话）；额外建 ownerId 索引，
 * 便于多账号场景按 owner 过滤，避免互相串数据。
 */

/** 会话记录，字段对应后端 LinkChatInfoVO */
export interface StoredSession {
  /** 会话 id（主键） */
  chatId: string
  /** 会话类型：单聊 / 群聊 */
  type: number
  /**
   * 会话分类（ChatSessionCategory）：0 用户、1 系统、2 机器人。
   * 决定发消息走哪个 action，必须随会话一起落库——否则刷新后先渲染本地会话表、
   * pull-chat 未回来之前给机器人发消息会错发成 DEFAULT_MESSAGE。
   */
  category?: number
  /** 会话标题（单聊为对方昵称，群聊为群名） */
  title: string
  avatar: string
  /** 这条会话属于谁的收件箱（owner 的 uid）；建索引 */
  ownerId: string
  /** 对端 id：单聊为对方 uid，群聊为 groupId */
  targetId: string
  /** 未读数（owner 私有） */
  unreadCount: number
  /** owner 已读到的消息 seq */
  lastReadSeq: number
  /** 会话内最新一条消息的 seq */
  lastMsgSeq: number
  /** 最后一条消息的摘要（列表直接展示） */
  lastMsgSummary: string
  /** 最后一条消息的业务类型（MessageType），用于决定摘要如何展示（如通知 1006 需解析 JSON） */
  lastMsgType?: number
  /** 最后一条消息的时间戳（毫秒） */
  lastMsgTime: number
  /** 是否置顶（owner 私有） */
  showTop: boolean
  /** 是否免打扰（owner 私有） */
  silence: boolean
  /** 是否从聊天栏移除（owner 私有，仅隐藏列表项不删历史） */
  hidden: boolean
  /** 会话是否可聊天：false 时（如被移出群）不可输入/发送/上传 */
  active: boolean
  /**
   * 未读的「@了我」消息 seq 列表（从旧到新，最多 10）。非空 → 列表红点 + "[有人@我]"；
   * 进会话上报已读后清空。刷新后从后端会话 VO 的 atList 重新获取。
   */
  atList?: number[]
  /** 最后一条消息的发送者群昵称（群聊列表摘要 "昵称:内容" 用；后端会话 VO 不带，前端本地维护） */
  lastMsgSndName?: string
  /** 最后一条消息是否本人发出 */
  lastMsgFromMe?: boolean
  /** 最后一条消息是否含 @（@消息摘要不加发送者前缀） */
  lastMsgHasMention?: boolean
}

const DB_NAME = 'cc-link-sessions'
const DB_VERSION = 1
const STORE_NAME = 'sessions'

let dbPromise: Promise<IDBDatabase> | null = null

function openDB(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const os = db.createObjectStore(STORE_NAME, { keyPath: 'chatId' })
        os.createIndex('ownerId', 'ownerId', { unique: false })
      }
    }
    req.onsuccess = () => {
      const db = req.result
      // 连接被意外关闭（浏览器回收、异常）时清空缓存，下次 openDB 重新打开，
      // 避免缓存里留着一个正在关闭/已死的连接，导致 db.transaction() 抛 InvalidStateError。
      db.onclose = () => {
        if (dbPromise) dbPromise = null
      }
      // 其他页签升级版本时会触发本页的 versionchange：主动关闭并清缓存，
      // 让被阻塞的升级得以进行，本页下次用到时再重开新连接。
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
    // 连接正在关闭时开事务会抛 InvalidStateError：丢弃这个失效连接、重开一次再试。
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

/**
 * 写库前把记录转成结构化克隆安全的纯对象。
 * 会话记录可能带 Vue 响应式代理字段（如从 reactive 会话拷来的 atList 数组），
 * 代理对象无法被 IndexedDB 的结构化克隆算法克隆（DataCloneError），故写入前统一快照。
 * 字段均为可 JSON 序列化的原始类型/数组，round-trip 安全（顺带丢弃 undefined 键）。
 */
function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

/** 新增/覆盖一条会话 */
export async function putSession(session: StoredSession): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.put(toPlain(session)))
}

/** 批量 upsert（如 /chat/pull-chat 拉取结果落库） */
export async function putSessions(sessions: StoredSession[]): Promise<void> {
  if (!sessions.length) return
  const s = await store('readwrite')
  await Promise.all(sessions.map((session) => promisify(s.put(toPlain(session)))))
}

/** 按 chatId 读取一条会话，不存在返回 undefined */
export async function getSession(chatId: string): Promise<StoredSession | undefined> {
  const s = await store('readonly')
  return promisify(s.get(chatId) as IDBRequest<StoredSession | undefined>)
}

/**
 * 读取全部会话；传 ownerId 时只取该用户的（走索引）。
 * 不在此处排序，交由调用方按「置顶优先、其次 lastMsgTime 倒序」渲染。
 */
export async function getAllSessions(ownerId?: string): Promise<StoredSession[]> {
  const s = await store('readonly')
  if (ownerId) {
    const index = s.index('ownerId')
    return promisify(index.getAll(ownerId) as IDBRequest<StoredSession[]>)
  }
  return promisify(s.getAll() as IDBRequest<StoredSession[]>)
}

/**
 * 局部更新一条会话：读出后合并 patch 再写回。会话不存在则忽略（返回 null）。
 * 用于 ACK / 收到消息 / 进入会话已读等只改少数字段的场景。
 * @returns 合并后的最新记录；会话不存在返回 null
 */
export async function patchSession(
  chatId: string,
  patch: Partial<StoredSession>,
): Promise<StoredSession | null> {
  const s = await store('readwrite')
  const cur = await promisify(s.get(chatId) as IDBRequest<StoredSession | undefined>)
  if (!cur) return null
  const next = { ...cur, ...patch }
  await promisify(s.put(next))
  return next
}

/** 删除一条会话 */
export async function deleteSession(chatId: string): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.delete(chatId))
}

/** 清空整张表（登出时调用，避免多账号串数据） */
export async function clearSessions(): Promise<void> {
  const s = await store('readwrite')
  await promisify(s.clear())
}
