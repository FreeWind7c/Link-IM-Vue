<script setup lang="ts">
import { Modal } from 'ant-design-vue'

/**
 * 我的个人信息弹窗：展示头像、昵称，昵称下方小字展示 userNo，旁边带复制按钮。
 * 显隐用 v-model:open；数据由父级传入，复制动作通过 emit('copy') 交父级处理。
 */
defineProps<{
  open: boolean
  name: string
  avatarUrl: string
  userNo: string
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'close'): void
  (e: 'copy'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    title="个人信息"
    :footer="null"
    :width="360"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="my-profile">
      <div class="my-profile-avatar">
        <img v-if="avatarUrl" :src="avatarUrl" :alt="name" />
        <span v-else>{{ (name || '?').charAt(0) }}</span>
      </div>
      <div class="my-profile-name">{{ name || '未命名' }}</div>
      <div class="my-profile-no">
        <span class="my-profile-no-text">账号：{{ userNo || '—' }}</span>
        <button
          v-if="userNo"
          class="my-profile-copy"
          title="复制账号"
          @click="emit('copy')"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              d="M16 1H4a2 2 0 0 0-2 2v14h2V3h12V1Zm3 4H8a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2Zm0 16H8V7h11v14Z"
            />
          </svg>
        </button>
      </div>
    </div>
  </Modal>
</template>
