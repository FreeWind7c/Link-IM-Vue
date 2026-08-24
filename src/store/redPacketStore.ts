/**
 * 红包状态缓存（内存映射）- 增强版
 *
 * 支持响应式更新：使用 Vue 的 reactive 使状态变化能触发组件重新渲染
 */

import { reactive } from 'vue'

export interface RedPacketState {
  /** 红包状态：0 进行中 1 已抢完 2 已过期退款 */
  status: number
  /** 已领取人 ID 列表 */
  claimantIds: string[]
  /** 剩余份数 */
  remainCount?: number
  /** 剩余金额 */
  remainAmount?: number | string
}

/**
 * 红包状态映射：packetId -> RedPacketState
 * 使用 Vue reactive 使其具有响应式
 */
const redPacketStateMap = reactive(new Map<string, RedPacketState>())

/**
 * 更新红包状态（来自 UPDATE_RED_PACKET 事件）
 */
export function updateRedPacketState(
  packetId: string,
  status: number,
  claimantId: string | null,
  remainCount?: number,
  remainAmount?: number | string
): void {
  const existing = redPacketStateMap.get(packetId)

  if (existing) {
    // 更新现有状态
    existing.status = status
    if (claimantId && !existing.claimantIds.includes(claimantId)) {
      existing.claimantIds.push(claimantId)
    }
    if (remainCount !== undefined) existing.remainCount = remainCount
    if (remainAmount !== undefined) existing.remainAmount = remainAmount
  } else {
    // 创建新状态
    redPacketStateMap.set(packetId, {
      status,
      claimantIds: claimantId ? [claimantId] : [],
      remainCount,
      remainAmount,
    })
  }

  // 打印日志方便调试
  console.log(`[RedPacketStore] 更新红包状态: ${packetId}, status: ${status}, claimantId: ${claimantId}`)
}

/**
 * 批量设置红包状态（来自详情接口或消息同步）
 */
export function setRedPacketState(packetId: string, state: RedPacketState): void {
  redPacketStateMap.set(packetId, state)
  console.log(`[RedPacketStore] 设置红包状态: ${packetId}`, state)
}

/**
 * 获取红包状态
 * @returns 红包状态，如果不存在则返回默认值（进行中、无领取人）
 */
export function getRedPacketState(packetId: string): RedPacketState {
  return (
    redPacketStateMap.get(packetId) || {
      status: 0, // 默认进行中
      claimantIds: [],
    }
  )
}

/**
 * 判断用户是否已领取红包
 */
export function hasClaimedRedPacket(packetId: string, userId: string): boolean {
  const state = redPacketStateMap.get(packetId)
  return state?.claimantIds.includes(userId) || false
}

/**
 * 清除红包状态缓存（用户登出时调用）
 */
export function clearRedPacketState(): void {
  redPacketStateMap.clear()
  console.log('[RedPacketStore] 清除所有红包状态')
}

/**
 * 获取响应式的红包状态映射（供 Vue 组件使用）
 */
export function useRedPacketStateMap() {
  return redPacketStateMap
}
