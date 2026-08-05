<script setup lang="ts">
import { computed } from 'vue'
import { Modal } from 'ant-design-vue'
import type { WalletRecord } from '@/entity'
import { formatMoney } from '@/utils/wallet'

/**
 * 钱包弹窗。两种形态：
 *  - created=false：钱包未初始化，展示「设置支付密码」（6 位数字，输两遍）；
 *  - created=true：上方余额 + 充值/提现，下方钱包流水（游标分页，点按加载更多）。
 * 自身不请求数据也不持有业务状态，全部由父级传入 / emit 出去。
 */
const props = defineProps<{
  open: boolean
  /** null=首屏还没问过后端，false=未初始化，true=已初始化 */
  created: boolean | null
  balance: number
  records: WalletRecord[]
  /** 首屏加载中 */
  loading: boolean
  /** 加载下一页中 */
  loadingMore: boolean
  /** 是否还有下一页 */
  hasMore: boolean
  password: string
  passwordConfirm: string
  /** 初始化请求进行中 */
  initing: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:password', value: string): void
  (e: 'update:passwordConfirm', value: string): void
  (e: 'init'): void
  (e: 'recharge'): void
  (e: 'withdraw'): void
  (e: 'load-more'): void
  (e: 'close'): void
}>()

/** 只留数字并截到 6 位，避免输入法/粘贴带进非法字符 */
function onPasswordInput(event: Event, field: 'password' | 'passwordConfirm') {
  const input = event.target as HTMLInputElement
  const value = input.value.replace(/\D/g, '').slice(0, 6)
  // 回写，保证 DOM 与状态一致（过滤掉字符时 input 自身不会自动回退）
  input.value = value
  if (field === 'password') {
    emit('update:password', value)
  } else {
    emit('update:passwordConfirm', value)
  }
}

const passwordFilled = computed(() => /^\d{6}$/.test(props.password))
const confirmFilled = computed(() => /^\d{6}$/.test(props.passwordConfirm))
/** 两边都填满 6 位才提示不一致，边输边报红太吵 */
const mismatch = computed(
  () => passwordFilled.value && confirmFilled.value && props.password !== props.passwordConfirm,
)
const canSubmit = computed(
  () => passwordFilled.value && confirmFilled.value && !mismatch.value && !props.initing,
)
</script>

<template>
  <Modal
    :open="open"
    title="钱包"
    :footer="null"
    :width="420"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="wallet">
      <!-- 首屏还没拿到 created 时先占位，避免闪一下「设置支付密码」 -->
      <div v-if="created === null || (loading && created !== false)" class="wallet-empty">
        加载中…
      </div>

      <!-- 形态一：钱包未初始化，先设置支付密码 -->
      <div v-else-if="created === false" class="wallet-init">
        <div class="wallet-init-icon">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M3 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2m-16 0v10a2 2 0 0 0 2 2h13a2 2 0 0 0 2-2v-3m-4-4h5v4h-5a2 2 0 0 1 0-4Z"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </div>
        <div class="wallet-init-title">开通钱包</div>
        <div class="wallet-init-desc">请设置 6 位数字支付密码，用于后续支付与提现</div>

        <label class="wallet-field">
          <span class="wallet-field-label">支付密码</span>
          <input
            :value="password"
            type="password"
            inputmode="numeric"
            autocomplete="new-password"
            maxlength="6"
            placeholder="请输入 6 位数字"
            @input="onPasswordInput($event, 'password')"
          />
        </label>

        <label class="wallet-field">
          <span class="wallet-field-label">确认密码</span>
          <input
            :value="passwordConfirm"
            type="password"
            inputmode="numeric"
            autocomplete="new-password"
            maxlength="6"
            placeholder="请再次输入"
            :class="{ error: mismatch }"
            @input="onPasswordInput($event, 'passwordConfirm')"
            @keyup.enter="canSubmit && emit('init')"
          />
        </label>

        <div v-if="mismatch" class="wallet-field-error">两次输入的支付密码不一致</div>

        <button class="wallet-init-submit" :disabled="!canSubmit" @click="emit('init')">
          {{ initing ? '开通中…' : '开通钱包' }}
        </button>
      </div>

      <!-- 形态二：正常钱包 -->
      <template v-else>
        <!-- 上方：余额 + 充值/提现 -->
        <div class="wallet-card">
          <div class="wallet-card-label">我的余额（元）</div>
          <div class="wallet-card-balance">
            <span class="wallet-card-symbol">¥</span>{{ formatMoney(balance) }}
          </div>
          <div class="wallet-card-actions">
            <button class="wallet-action primary" @click="emit('recharge')">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 5v14m-7-7h14"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                />
              </svg>
              充值
            </button>
            <button class="wallet-action" @click="emit('withdraw')">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path
                  d="M12 19V5m-7 7 7 7 7-7"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
              提现
            </button>
          </div>
        </div>

        <!-- 下方：钱包流水 -->
        <div class="wallet-flow">
          <div class="wallet-flow-title">钱包流水</div>

          <template v-if="records.length">
            <ul class="wallet-flow-list">
              <li v-for="record in records" :key="record.id" class="wallet-flow-item">
                <div class="wallet-flow-icon" :class="record.type">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      :d="
                        record.type === 'income' ? 'M12 19V5m-7 7 7-7 7 7' : 'M12 5v14m-7-7 7 7 7-7'
                      "
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    />
                  </svg>
                </div>
                <div class="wallet-flow-info">
                  <div class="wallet-flow-name">{{ record.title }}</div>
                  <div class="wallet-flow-time">
                    {{ record.time }}
                    <span v-if="record.remark" class="wallet-flow-remark"
                      >· {{ record.remark }}</span
                    >
                  </div>
                </div>
                <div class="wallet-flow-amount" :class="record.type">
                  {{ record.type === 'income' ? '+' : '-' }}{{ formatMoney(record.amount) }}
                </div>
              </li>
            </ul>

            <!-- 游标分页：点按加载下一页 -->
            <button
              v-if="hasMore"
              class="wallet-more"
              :disabled="loadingMore"
              @click="emit('load-more')"
            >
              {{ loadingMore ? '加载中…' : '加载更多' }}
            </button>
            <div v-else class="wallet-more-end">没有更多了</div>
          </template>

          <div v-else class="wallet-empty">暂无流水记录</div>
        </div>
      </template>
    </div>
  </Modal>
</template>
