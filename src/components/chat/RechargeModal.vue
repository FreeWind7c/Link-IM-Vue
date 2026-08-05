<script setup lang="ts">
import { computed } from 'vue'
import { Modal } from 'ant-design-vue'

/**
 * 充值弹窗：输入兑换密钥换成余额。
 * 从钱包弹窗的「充值」按钮打开，叠在钱包弹窗之上（antd Modal 自行处理层级）。
 * 自身不请求数据也不持有业务状态，全部由父级传入 / emit 出去。
 */
const props = defineProps<{
  open: boolean
  /** 兑换密钥 */
  secretKey: string
  /** 兑换请求进行中 */
  redeeming: boolean
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'update:secretKey', value: string): void
  (e: 'redeem'): void
  (e: 'close'): void
}>()

/** 去掉首尾空白：密钥多为复制粘贴而来，容易带上空格/换行 */
function onKeyInput(event: Event) {
  const input = event.target as HTMLInputElement
  const value = input.value.trim()
  input.value = value
  emit('update:secretKey', value)
}

const canSubmit = computed(() => props.secretKey.length > 0 && !props.redeeming)

function onSubmit() {
  if (canSubmit.value) emit('redeem')
}
</script>

<template>
  <Modal
    :open="open"
    title="充值"
    :footer="null"
    :width="380"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="recharge">
      <div class="recharge-icon">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M15 7a4 4 0 1 1 3.9 4.9L11 19.8a2 2 0 0 1-1.4.6H7v2H4v-3l6.9-6.9A4 4 0 0 1 15 7Zm1.5 1.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3Z"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
      </div>
      <div class="recharge-desc">输入兑换密钥，兑换成功后金额将直接进入钱包余额</div>

      <label class="recharge-field">
        <span class="recharge-field-label">兑换密钥</span>
        <input
          :value="secretKey"
          type="text"
          autocomplete="off"
          spellcheck="false"
          placeholder="请输入兑换密钥"
          @input="onKeyInput"
          @keyup.enter="onSubmit"
        />
      </label>

      <button class="recharge-submit" :disabled="!canSubmit" @click="onSubmit">
        {{ redeeming ? '兑换中…' : '兑换' }}
      </button>
    </div>
  </Modal>
</template>
