<script setup lang="ts">
import { computed } from 'vue'
import { Modal } from 'ant-design-vue'

/**
 * 发红包弹窗。
 *  - 单聊：填金额 + 祝福语（后端 type=1，个数固定 1）；
 *  - 群聊：额外填个数（后端 type=2 拼手气红包，总额在个数之间随机分配）。
 * 另需支付密码——接口的 password 字段是必填项，与开通钱包时设的 6 位数字一致。
 *
 * 与 WalletModal 一样，自身不请求数据也不持有业务状态，全部由父级传入 / emit 出去。
 */
const props = defineProps<{
  open: boolean
  /** 群聊会话：多一个「红包个数」，且发的是拼手气红包 */
  isGroup: boolean
  /** 会话名（群名 / 对方昵称），仅用于标题下的说明 */
  peerName: string
  /** 金额输入的原始字符串（不用 number，避免中间态如 "1." 被吞掉） */
  amount: string
  count: string
  blessing: string
  password: string
  /** 提交中 */
  sending: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:amount', value: string): void
  (e: 'update:count', value: string): void
  (e: 'update:blessing', value: string): void
  (e: 'update:password', value: string): void
  (e: 'send'): void
  (e: 'close'): void
}>()

/** 单个红包最大金额（元），与后端风控保持一致时再调整 */
const MAX_AMOUNT = 20000
/** 拼手气红包最多拆几个 */
const MAX_COUNT = 100

/** 金额：只留数字和一个小数点，最多两位小数 */
function onAmountInput(event: Event) {
  const input = event.target as HTMLInputElement
  let value = input.value.replace(/[^\d.]/g, '')
  // 只保留第一个小数点
  const dot = value.indexOf('.')
  if (dot >= 0) {
    value = value.slice(0, dot + 1) + value.slice(dot + 1).replace(/\./g, '')
    value = value.slice(0, dot + 3)
  }
  // 去掉多余前导 0（"012" → "12"，但保留 "0.5" 的 0）
  value = value.replace(/^0+(?=\d)/, '')
  input.value = value
  emit('update:amount', value)
}

/** 个数：纯整数 */
function onCountInput(event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 3)
  input.value = value
  emit('update:count', value)
}

/** 支付密码：6 位数字，与开通钱包处同一套过滤 */
function onPasswordInput(event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.replace(/\D/g, '').slice(0, 6)
  input.value = value
  emit('update:password', value)
}

const amountNum = computed(() => Number(props.amount))
const countNum = computed(() => Number(props.count))

/** 金额展示：填了才显示数字，否则显示 0.00 占位 */
const amountText = computed(() =>
  Number.isFinite(amountNum.value) && amountNum.value > 0 ? amountNum.value.toFixed(2) : '0.00',
)

const amountValid = computed(
  () => Number.isFinite(amountNum.value) && amountNum.value > 0 && amountNum.value <= MAX_AMOUNT,
)
const countValid = computed(
  () => !props.isGroup || (Number.isInteger(countNum.value) && countNum.value >= 1 && countNum.value <= MAX_COUNT),
)
const passwordValid = computed(() => /^\d{6}$/.test(props.password))

/** 金额超限/个数超限即时报错；空值不报（还没开始填就飘红太吵） */
const amountError = computed(() => {
  if (!props.amount) return ''
  if (!Number.isFinite(amountNum.value) || amountNum.value <= 0) return '请输入正确的金额'
  if (amountNum.value > MAX_AMOUNT) return `单个红包不超过 ${MAX_AMOUNT} 元`
  return ''
})

const countError = computed(() => {
  if (!props.isGroup || !props.count) return ''
  if (countNum.value < 1 || countNum.value > MAX_COUNT) return `红包个数需在 1~${MAX_COUNT} 之间`
  return ''
})

/** 拼手气红包每个至少 0.01 元，总额不够拆时先拦下来 */
const splitError = computed(() => {
  if (!props.isGroup || !amountValid.value || !countValid.value || !props.count) return ''
  return amountNum.value < countNum.value * 0.01 ? '金额太少，不够拆成这么多个红包' : ''
})

const canSubmit = computed(
  () =>
    amountValid.value &&
    countValid.value &&
    passwordValid.value &&
    !splitError.value &&
    !props.sending,
)

function onSubmit() {
  if (canSubmit.value) emit('send')
}
</script>

<template>
  <Modal
    :open="open"
    title="发红包"
    :footer="null"
    :width="400"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="packet">
      <!-- 顶部金额卡片：把当前填写的金额放大展示 -->
      <div class="packet-card">
        <div class="packet-card-label">
          {{ isGroup ? '拼手气红包' : '普通红包' }}
          <span v-if="peerName" class="packet-card-peer">· 发给 {{ peerName }}</span>
        </div>
        <div class="packet-card-amount">
          <span class="packet-card-symbol">¥</span>{{ amountText }}
        </div>
      </div>

      <label class="packet-field">
        <span class="packet-field-label">红包金额（元）</span>
        <input
          :value="amount"
          type="text"
          inputmode="decimal"
          placeholder="0.00"
          :class="{ error: !!amountError }"
          @input="onAmountInput"
        />
      </label>
      <div v-if="amountError" class="packet-field-error">{{ amountError }}</div>

      <!-- 群聊才有个数：单聊红包只发给对方一个人 -->
      <template v-if="isGroup">
        <label class="packet-field">
          <span class="packet-field-label">红包个数</span>
          <input
            :value="count"
            type="text"
            inputmode="numeric"
            placeholder="填写红包个数"
            :class="{ error: !!countError }"
            @input="onCountInput"
          />
        </label>
        <div v-if="countError" class="packet-field-error">{{ countError }}</div>
        <div v-else-if="splitError" class="packet-field-error">{{ splitError }}</div>
      </template>

      <label class="packet-field">
        <span class="packet-field-label">祝福语</span>
        <input
          :value="blessing"
          type="text"
          maxlength="30"
          placeholder="恭喜发财，大吉大利"
          @input="emit('update:blessing', ($event.target as HTMLInputElement).value)"
        />
      </label>

      <label class="packet-field">
        <span class="packet-field-label">支付密码</span>
        <input
          :value="password"
          type="password"
          inputmode="numeric"
          autocomplete="off"
          maxlength="6"
          placeholder="请输入 6 位支付密码"
          class="packet-password"
          @input="onPasswordInput"
          @keyup.enter="onSubmit"
        />
      </label>

      <button class="packet-submit" :disabled="!canSubmit" @click="onSubmit">
        {{ sending ? '发送中…' : '塞钱进红包' }}
      </button>
    </div>
  </Modal>
</template>
