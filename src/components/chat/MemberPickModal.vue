<script setup lang="ts">
import { Modal } from 'ant-design-vue'
import { avatarChar, colorOf } from '@/utils/chat'
import type { LinkGroupMemberVO } from '@/model/entity/LinkGroupMemberVO'

/**
 * 群成员选择弹窗：从给定成员列表中多选（按 userId），用于「移除成员」「设为管理员」。
 * 显隐用 v-model:open；标题、确认按钮文案、加载态由父级传入。
 */
defineProps<{
  open: boolean
  title: string
  confirmText: string
  members: LinkGroupMemberVO[]
  selectedIds: string[]
  busy: boolean
  /** 成员列表拉取中：先显示占位，避免空列表被误读成「群里没人」 */
  loading?: boolean
  /** 列表为空时的占位文案 */
  emptyText?: string
}>()

const emit = defineEmits<{
  (e: 'update:open', value: boolean): void
  (e: 'toggle', userId: string): void
  (e: 'confirm'): void
  (e: 'close'): void
}>()
</script>

<template>
  <Modal
    :open="open"
    :title="title"
    :footer="null"
    :width="420"
    @update:open="emit('update:open', $event)"
    @cancel="emit('close')"
  >
    <div class="group-chat">
      <ul v-if="members.length" class="friend-pick-list">
        <li
          v-for="m in members"
          :key="m.userId"
          class="friend-pick-item"
          :class="{ selected: selectedIds.includes(m.userId) }"
          @click="emit('toggle', m.userId)"
        >
          <span class="friend-pick-check" :class="{ checked: selectedIds.includes(m.userId) }">
            <svg v-if="selectedIds.includes(m.userId)" viewBox="0 0 24 24" aria-hidden="true">
              <path
                d="M20 6 9 17l-5-5"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
          </span>
          <div class="friend-pick-avatar" :style="{ background: colorOf(m.userId) }">
            <span>{{ avatarChar(m.nickname) }}</span>
          </div>
          <div class="friend-pick-name">{{ m.nickname || m.userId }}</div>
        </li>
      </ul>
      <div v-else-if="loading" class="friend-pick-empty">加载中…</div>
      <div v-else class="friend-pick-empty">{{ emptyText || '没有可选成员' }}</div>

      <div class="group-chat-footer">
        <span class="group-chat-count">已选 {{ selectedIds.length }} 人</span>
        <button
          class="group-chat-btn"
          :disabled="selectedIds.length < 1 || busy || loading"
          @click="emit('confirm')"
        >
          {{ busy ? '处理中…' : confirmText }}
        </button>
      </div>
    </div>
  </Modal>
</template>
