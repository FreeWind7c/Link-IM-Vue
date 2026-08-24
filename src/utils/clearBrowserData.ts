/**
 * 浏览器数据清理工具
 *
 * 退出登录时彻底清除所有缓存数据，包括：
 * - 所有 localStorage
 * - 所有 sessionStorage
 * - 所有 IndexedDB 数据库
 * - 所有 Cache Storage
 */

/**
 * 清除所有 IndexedDB 数据库
 */
async function clearAllIndexedDB(): Promise<void> {
  try {
    // 获取所有数据库名称
    const databases = await indexedDB.databases()

    // 删除每一个数据库
    const deletePromises = databases.map(dbInfo => {
      return new Promise<void>((resolve, reject) => {
        const dbName = dbInfo.name
        if (!dbName) {
          resolve()
          return
        }

        console.log(`[清理] 删除 IndexedDB: ${dbName}`)
        const deleteRequest = indexedDB.deleteDatabase(dbName)

        deleteRequest.onsuccess = () => {
          console.log(`[清理] 已删除 IndexedDB: ${dbName}`)
          resolve()
        }

        deleteRequest.onerror = () => {
          console.error(`[清理] 删除 IndexedDB 失败: ${dbName}`, deleteRequest.error)
          reject(deleteRequest.error)
        }

        deleteRequest.onblocked = () => {
          console.warn(`[清理] 删除 IndexedDB 被阻塞: ${dbName}`)
          // 即使被阻塞也继续，不阻断整体流程
          resolve()
        }
      })
    })

    await Promise.allSettled(deletePromises)
  } catch (err) {
    console.error('[清理] 清除 IndexedDB 失败：', err)
  }
}

/**
 * 清除所有 Cache Storage
 */
async function clearAllCaches(): Promise<void> {
  if (!('caches' in window)) {
    console.log('[清理] 当前浏览器不支持 Cache Storage')
    return
  }

  try {
    const cacheNames = await caches.keys()
    console.log(`[清理] 找到 ${cacheNames.length} 个缓存`)

    const deletePromises = cacheNames.map(async cacheName => {
      console.log(`[清理] 删除缓存: ${cacheName}`)
      await caches.delete(cacheName)
    })

    await Promise.allSettled(deletePromises)
  } catch (err) {
    console.error('[清理] 清除 Cache Storage 失败：', err)
  }
}

/**
 * 清除所有 localStorage
 */
function clearAllLocalStorage(): void {
  try {
    const count = localStorage.length
    console.log(`[清理] 清除 localStorage (${count} 项)`)
    localStorage.clear()
  } catch (err) {
    console.error('[清理] 清除 localStorage 失败：', err)
  }
}

/**
 * 清除所有 sessionStorage
 */
function clearAllSessionStorage(): void {
  try {
    const count = sessionStorage.length
    console.log(`[清理] 清除 sessionStorage (${count} 项)`)
    sessionStorage.clear()
  } catch (err) {
    console.error('[清理] 清除 sessionStorage 失败：', err)
  }
}

/**
 * 清除所有浏览器数据
 *
 * 按顺序执行：
 * 1. 同步清理：localStorage、sessionStorage
 * 2. 异步清理：IndexedDB、Cache Storage
 *
 * 单项失败不阻断整体流程，使用 allSettled 逐个兜底
 */
export async function clearAllBrowserData(): Promise<void> {
  console.log('[清理] 开始清除所有浏览器数据...')

  // 同步清理
  clearAllLocalStorage()
  clearAllSessionStorage()

  // 异步清理
  const tasks = [
    { name: 'IndexedDB', fn: clearAllIndexedDB() },
    { name: 'Cache Storage', fn: clearAllCaches() },
  ]

  const results = await Promise.allSettled(tasks.map(t => t.fn))

  results.forEach((result, index) => {
    const task = tasks[index]
    if (!task) return

    if (result.status === 'rejected') {
      console.error(`[清理] ${task.name} 清理失败：`, result.reason)
    } else {
      console.log(`[清理] ${task.name} 清理完成`)
    }
  })

  console.log('[清理] 所有浏览器数据清除完成')
}
