/**
 * Vue Composable：红包状态钩子
 *
 * 懒加载策略：红包表中没有数据时，默认展示状态 0（进行中）。
 * 点击红包时才查询详情，获取真实状态并更新红包表。
 */

import { computed, unref, ref, watch, type Ref } from 'vue'
import { getRedPacket, redPacketUpdateTrigger, type RedPacketRecord } from '@/tcp/redPacketDB'

/**
 * 使用红包状态（响应式，懒加载）
 *
 * @param packetId 红包 ID（支持 Ref）
 * @param userId 当前用户 ID（用于判断是否已领取，支持 Ref）
 * @returns 红包状态的响应式引用
 *
 * 懒加载逻辑：
 * - 红包表中没有数据 → 默认状态 0（进行中），显示"领取红包"
 * - 点击红包时查询详情 → 更新红包表 → UI 自动刷新为真实状态
 *
 * 响应式更新：
 * - 监听 redPacketUpdateTrigger，任何红包更新都会触发重新查询
 */
export function useRedPacket(
  packetId: string | undefined | Ref<string | undefined>,
  userId: string | undefined | Ref<string | undefined>
) {
  // 红包完整记录（响应式）
  const redPackRecord = ref<RedPacketRecord | null>(null)
  // 是否正在加载
  const loading = ref(false)

  // 查询红包数据的函数
  const loadRedPacket = async () => {
    const id = unref(packetId)
    if (!id) {
      redPackRecord.value = null
      return
    }
    loading.value = true
    redPackRecord.value = await getRedPacket(id)
    loading.value = false
  }

  // 监听 packetId 变化
  watch(
    () => unref(packetId),
    () => {
      void loadRedPacket()
    },
    { immediate: true }
  )

  // 监听全局红包更新触发器（任何红包更新都会触发）
  watch(redPacketUpdateTrigger, () => {
    void loadRedPacket()
  })

  // 用户是否已领取（懒加载时默认 false）
  const isGrabbed = computed(() => {
    const uid = unref(userId)
    if (!uid || !redPackRecord.value) return false
    return redPackRecord.value.claimantIds.includes(uid)
  })

  // 红包状态（懒加载时默认 0 = 进行中）
  const status = computed(() => redPackRecord.value?.status ?? 0)

  // 红包是否进行中
  const isOngoing = computed(() => status.value === 0)

  // 红包是否已抢完
  const isFinished = computed(() => status.value === 1)

  // 红包是否已过期
  const isExpired = computed(() => status.value === 2)

  // 红包状态文案
  const statusText = computed(() => {
    if (isGrabbed.value) return '已领取'
    if (isExpired.value) return '已过期'
    if (isFinished.value) return '已被领完'
    return '领取红包'
  })

  // 是否可以领取（进行中 + 未领取）
  const canGrab = computed(() => isOngoing.value && !isGrabbed.value)

  // 提供刷新方法（点击红包后查询详情，或手动触发）
  const refresh = loadRedPacket

  return {
    redPackRecord,
    loading,
    isGrabbed,
    isOngoing,
    isFinished,
    isExpired,
    statusText,
    canGrab,
    refresh,
  }
}
