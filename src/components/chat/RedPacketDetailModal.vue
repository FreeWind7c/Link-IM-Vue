<script setup lang="ts">
import { computed } from 'vue'
import { Modal } from 'ant-design-vue'
import type { LinkRedPacketVO } from '@/model/entity/LinkRedPacketVO'
import { colorOf } from '@/utils/chat'
import { formatMoney, toAmount } from '@/utils/wallet'
import ConvAvatar from './ConvAvatar.vue'

/**
 * 红包详情弹窗。两种形态，由 cover 决定：
 *  - cover=true：拆红包封面（接收方 + 红包进行中）。大红卡片 + 「开」按钮，
 *    底部留「查看红包详情」入口，点了才去拉详情；
 *  - cover=false：红包详情。展示总金额 / 剩余金额 / 总个数 / 剩余个数 + 领取记录。
 *    发送方点自己发的红包、以及已抢完 / 已过期的红包都直接进这一态。
 *
 * 与其他弹窗一致：自身不请求数据、不持业务状态，全部由父级传入 / emit 出去。
 */
const props = defineProps<{
  open: boolean
  /** true=拆红包封面态，false=详情态 */
  cover: boolean
  /** 详情请求进行中 */
  loading: boolean
  /** 领取请求进行中：置灰「开」防连点 */
  grabbing?: boolean
  /** 红包详情，未拉到时为 null */
  detail: LinkRedPacketVO | null
  /** 祝福语（取自消息 data，封面与详情头部都用它） */
  blessing: string
  /** 发红包的人（自己发的传「我」），用于标题「XX 的红包」 */
  senderName: string
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  /** 点「开」：领取红包 */
  (e: 'grab'): void
  /** 封面态点「查看红包详情」：拉详情并切到详情态 */
  (e: 'detail'): void
  (e: 'close'): void
}>()

/** BigDecimal 可能是数字也可能是字符串，统一过一遍 toAmount 再格式化 */
const totalAmount = computed(() => toAmount(props.detail?.totalAmount))
const remainAmount = computed(() => toAmount(props.detail?.remainAmount))
const totalCount = computed(() => props.detail?.totalCount ?? 0)
const remainCount = computed(() => props.detail?.remainCount ?? 0)

const records = computed(() => props.detail?.records ?? [])

/** 已领取份数 = 总份数 - 剩余份数（后端不单独下发，这里推导；负数归零） */
const takenCount = computed(() => Math.max(0, totalCount.value - remainCount.value))
</script>

<template>
  <Modal
    :open="open"
    :title="cover ? undefined : '红包详情'"
    :footer="null"
    :width="400"
    :wrap-class-name="cover ? 'packet-open-modal' : ''"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <!-- 形态一：拆红包封面（接收方 + 进行中） -->
    <div v-if="cover" class="packet-open">
      <div class="packet-open-from">{{ senderName }} 的红包</div>
      <div class="packet-open-blessing">{{ blessing }}</div>
      <button class="packet-open-btn" :disabled="grabbing" @click="emit('grab')">开</button>
      <button class="packet-open-detail" @click="emit('detail')">查看红包详情 ›</button>
    </div>

    <!-- 形态二：红包详情 -->
    <div v-else class="packet-detail">
      <div v-if="loading" class="packet-detail-empty">加载中…</div>

      <template v-else-if="detail">
        <!-- 头部：谁发的 + 祝福语 + 总金额 -->
        <div class="packet-detail-head">
          <div class="packet-detail-from">{{ senderName }} 的红包</div>
          <div class="packet-detail-blessing">{{ blessing }}</div>
          <div class="packet-detail-amount">
            <span class="packet-detail-symbol">¥</span>{{ formatMoney(totalAmount) }}
          </div>
          <div class="packet-detail-amount-label">红包总金额</div>
        </div>

        <!-- 剩余金额 / 总个数 / 剩余个数 -->
        <div class="packet-detail-stats">
          <div class="packet-detail-stat">
            <div class="packet-detail-stat-value">¥{{ formatMoney(remainAmount) }}</div>
            <div class="packet-detail-stat-label">剩余金额</div>
          </div>
          <div class="packet-detail-stat">
            <div class="packet-detail-stat-value">{{ totalCount }}</div>
            <div class="packet-detail-stat-label">总个数</div>
          </div>
          <div class="packet-detail-stat">
            <div class="packet-detail-stat-value">{{ remainCount }}</div>
            <div class="packet-detail-stat-label">剩余个数</div>
          </div>
        </div>

        <!-- 领取记录 -->
        <div class="packet-detail-records">
          <div class="packet-detail-records-title">
            已领取 {{ takenCount }}/{{ totalCount }} 个
          </div>

          <ul v-if="records.length" class="packet-record-list">
            <li v-for="(rec, i) in records" :key="rec.userId || i" class="packet-record-item">
              <ConvAvatar
                class="packet-record-avatar"
                :name="rec.nickname || rec.userId"
                :avatar="rec.avatar"
                :color="colorOf(rec.nickname || rec.userId)"
                small
              />
              <span class="packet-record-name">{{ rec.nickname || rec.userId }}</span>
              <span class="packet-record-amount">{{ formatMoney(toAmount(rec.amount)) }} 元</span>
            </li>
          </ul>

          <div v-else class="packet-detail-empty">还没有人领取</div>
        </div>
      </template>

      <div v-else class="packet-detail-empty">红包详情获取失败</div>
    </div>
  </Modal>
</template>
